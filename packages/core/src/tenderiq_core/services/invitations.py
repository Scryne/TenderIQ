"""Üye daveti servisi (Sprint 3.3-E-2) — oluşturma, önizleme (lookup) ve kabul.

Davet, ``Invitation`` (RLS'siz kimlik tablosu) satırıdır; ham token e-postayla
gider, DB'de yalnız SHA-256 **özeti** tutulur. Kabul (accept) kimliksiz çalışır:
davet edilen e-postaya karşılık bir kullanıcı yoksa parola belirlenerek yeni hesap
açılır (davet linki e-posta sahipliğini kanıtladığından ``email_verified=True``),
varsa yalnızca üyelik eklenir. İş orkestrasyonu buradadır; HTTP/e-posta/oran-sınırı
ve denetim (audit) bağlamı router'ın sorumluluğundadır.
"""

from __future__ import annotations

import hashlib
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from tenderiq_core.models import (
    Invitation,
    InvitationStatus,
    Membership,
    Organization,
    Role,
    User,
)
from tenderiq_core.security.passwords import hash_password
from tenderiq_core.services.auth import normalize_email

_TOKEN_BYTES = 32  # 256-bit entropi


class InvitationError(Exception):
    """Davet iş kuralı hatalarının temeli."""


class InvitationNotFoundError(InvitationError):
    """Token'a karşılık gelen davet yok."""


class InvitationNotPendingError(InvitationError):
    """Davet zaten kabul edilmiş veya iptal edilmiş (tek-kullanımlık)."""


class InvitationExpiredError(InvitationError):
    """Davetin süresi dolmuş."""


class EmailAlreadyMemberError(InvitationError):
    """Bu e-posta zaten organizasyonun üyesi."""


class PasswordRequiredError(InvitationError):
    """Yeni hesap için parola gerekli (davet edilen kullanıcı henüz kayıtlı değil)."""


def _hash_token(token: str) -> str:
    """Ham token'ın SHA-256 hex özeti (DB'de saklanan biçim)."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _normalize_email(email: str) -> str:
    """Hesap kimliğiyle AYNI kanonik biçim (bkz. ``services.auth.normalize_email``)."""
    return normalize_email(email)


async def _find_active_member(
    session: AsyncSession, *, organization_id: uuid.UUID, email: str
) -> User | None:
    """E-posta bu organizasyonda aktif üye mi? (case-insensitive) — üyeyse User döner."""
    member: User | None = await session.scalar(
        select(User)
        .join(Membership, Membership.user_id == User.id)
        .where(
            Membership.organization_id == organization_id,
            func.lower(User.email) == email,
        )
    )
    return member


async def create_invitation(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    email: str,
    role: Role,
    invited_by_user_id: uuid.UUID | None,
    ttl_hours: int,
) -> tuple[Invitation, str]:
    """Bir davet oluşturur ve (davet, ham_token) döndürür.

    E-posta zaten üyeyse ``EmailAlreadyMemberError``. Aynı e-posta için bekleyen
    (PENDING) bir davet varsa süperse edilir (eskisi REVOKED, yenisi üretilir) —
    bu davranış aynı zamanda "yeniden gönder" işlevi görür.
    """
    normalized = _normalize_email(email)
    if await _find_active_member(session, organization_id=organization_id, email=normalized):
        raise EmailAlreadyMemberError(normalized)

    # Aynı (org, e-posta) için bekleyen davetleri süperse et (tek aktif davet).
    stale = (
        await session.scalars(
            select(Invitation).where(
                Invitation.organization_id == organization_id,
                func.lower(Invitation.email) == normalized,
                Invitation.status == InvitationStatus.PENDING,
            )
        )
    ).all()
    for old in stale:
        old.status = InvitationStatus.REVOKED

    token = secrets.token_urlsafe(_TOKEN_BYTES)
    invitation = Invitation(
        organization_id=organization_id,
        email=normalized,
        role=role,
        token_hash=_hash_token(token),
        status=InvitationStatus.PENDING,
        expires_at=datetime.now(UTC) + timedelta(hours=ttl_hours),
        invited_by_user_id=invited_by_user_id,
    )
    session.add(invitation)
    await session.flush()
    return invitation, token


async def _load_pending(session: AsyncSession, *, token: str, lock: bool = False) -> Invitation:
    """Token'a karşılık gelen daveti yükler ve PENDING + süresi geçmemiş olduğunu doğrular.

    ``lock``: kabul yolu satırı kilitler; kilitsiz iki eşzamanlı istek aynı tek
    kullanımlık daveti iki kez harcayabilirdi.
    """
    statement = select(Invitation).where(Invitation.token_hash == _hash_token(token))
    if lock:
        statement = statement.with_for_update()
    invitation: Invitation | None = await session.scalar(statement)
    if invitation is None:
        raise InvitationNotFoundError
    if invitation.status is not InvitationStatus.PENDING:
        raise InvitationNotPendingError
    expires_at = invitation.expires_at
    if expires_at.tzinfo is None:  # DB timezone-aware döner; savunmacı normalize
        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= datetime.now(UTC):
        raise InvitationExpiredError
    return invitation


async def _open_organization(session: AsyncSession, invitation: Invitation) -> Organization:
    """Davetin organizasyonu; kapatılmışsa (yumuşak silme) davet de geçersizdir."""
    organization = await session.scalar(
        select(Organization).where(Organization.id == invitation.organization_id)
    )
    if organization is None:
        raise InvitationNotFoundError
    return organization


async def _verified_account(session: AsyncSession, *, email: str) -> tuple[User | None, bool]:
    """(hesap, sahipliği kanıtlanmış mı).

    Doğrulanmamış hesabın parolasını, adresin sahibi değil BAŞKASI belirlemiş
    olabilir. Böyle bir hesaba parola sorulmadan üyelik eklemek, davetli adına
    önceden hesap açan birine organizasyonun verisini açardı.
    """
    account: User | None = await session.scalar(select(User).where(func.lower(User.email) == email))
    return account, account is not None and account.email_verified


@dataclass(frozen=True)
class InvitationPreview:
    """Kabul ekranı için davetin kimliksiz önizlemesi."""

    organization_id: uuid.UUID
    organization_name: str
    email: str
    role: Role
    account_exists: bool  # doğrulanmış bir hesabı var mı (parola istenmez)


async def lookup_invitation(session: AsyncSession, *, token: str) -> InvitationPreview:
    """Geçerli bir daveti önizler (kimliksiz). Geçersiz/süresi dolmuş → hata yükseltir."""
    invitation = await _load_pending(session, token=token)
    org = await _open_organization(session, invitation)
    _, verified = await _verified_account(session, email=invitation.email)
    return InvitationPreview(
        organization_id=org.id,
        organization_name=org.name,
        email=invitation.email,
        role=invitation.role,
        account_exists=verified,
    )


@dataclass(frozen=True)
class AcceptResult:
    """Kabul sonucu: kullanıcı, oluşan/var olan üyelik ve yeni-hesap işareti."""

    user: User
    membership: Membership
    invitation_id: uuid.UUID
    organization_id: uuid.UUID
    role: Role
    account_created: bool
    #: Parola bu kabulde belirlendi (yeni hesap ya da devralınan doğrulanmamış
    #: hesap): çağıran eski oturumları düşürmeli ve otomatik giriş yapabilir.
    password_set: bool


async def accept_invitation(
    session: AsyncSession,
    *,
    token: str,
    full_name: str | None,
    password: str | None,
) -> AcceptResult:
    """Bir daveti kabul eder: kullanıcıyı bulur/oluşturur ve üyelik ekler.

    Kullanıcı yoksa ``password`` zorunludur (``PasswordRequiredError``); yeni hesap
    ``email_verified=True`` açılır (davet linki e-posta sahipliğini kanıtlar). Kullanıcı
    zaten üyeyse mevcut üyelik korunur (rol değişmez), davet yine de tüketilir.

    Hesap var ama e-postası doğrulanmamışsa yeni hesap gibi davranılır: parola
    zorunludur ve eskisinin yerine yazılır (bkz. ``_verified_account``).
    """
    invitation = await _load_pending(session, token=token, lock=True)
    await _open_organization(session, invitation)

    user, verified = await _verified_account(session, email=invitation.email)
    account_created = False
    password_set = False
    if user is not None and not verified:
        if not password:
            raise PasswordRequiredError
        user.hashed_password = hash_password(password)
        user.email_verified = True
        if full_name:
            user.full_name = full_name
        password_set = True
    if user is None:
        if not password:
            raise PasswordRequiredError
        user = User(
            email=invitation.email,
            full_name=full_name,
            hashed_password=hash_password(password),
            email_verified=True,
        )
        session.add(user)
        await session.flush()
        account_created = True
        password_set = True

    membership: Membership | None = await session.scalar(
        select(Membership).where(
            Membership.user_id == user.id,
            Membership.organization_id == invitation.organization_id,
        )
    )
    if membership is None:
        membership = Membership(
            user_id=user.id,
            organization_id=invitation.organization_id,
            role=invitation.role,
        )
        session.add(membership)
        await session.flush()

    invitation.status = InvitationStatus.ACCEPTED
    invitation.accepted_at = datetime.now(UTC)
    await session.flush()
    return AcceptResult(
        user=user,
        membership=membership,
        invitation_id=invitation.id,
        organization_id=invitation.organization_id,
        role=membership.role,
        account_created=account_created,
        password_set=password_set,
    )
