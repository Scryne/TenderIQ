"""E-posta gönderim servisi: bastırma + tekrar koruması + gönderim.

Bu katman sağlayıcıdan bağımsız **kuralları** uygular; sağlayıcı yalnız taşır.

Üç kural:

1. **Bastırma.** Kalıcı bounce/şikâyet almış adrese gönderilmez — aksi hâlde
   gönderen alan adının itibarı düşer ve meşru e-postalar da spam'e düşer.
2. **Tekrar koruması.** ``idempotency_key`` verilmişse aynı olay iki kez
   e-posta üretmez. Webhook'lar mükerrer teslim eder; kullanıcı aynı ödeme için
   iki "ödemeniz alındı" almamalıdır.
3. **Bastırmayı yalnız elle tetiklenen gönderim aşar** (``manual_retry=True``).
   Kural mesajın türüne değil, gönderimin kaynağına bağlıdır.
4. **Gönderim çağıranı düşürmez.** Sağlayıcı hatası loglanır; kayıt/davet gibi
   akışlar e-postaya bağlı değildir (kullanıcı yeniden gönderim isteyebilir).
   Çağıran isterse ``raise_on_error=True`` ile bu davranışı kapatır.
"""

from __future__ import annotations

import hashlib
from enum import StrEnum

from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from tenderiq_core.config import Settings
from tenderiq_core.email.message import EmailMessage
from tenderiq_core.email.provider import EmailDeliveryError, EmailProvider
from tenderiq_core.logging import get_logger, mask_email
from tenderiq_core.models import EmailSuppression
from tenderiq_core.services.auth import normalize_email

logger = get_logger("tenderiq.core.email")

#: Tekrar koruması anahtarının yaşam süresi. Webhook mükerrer teslimleri
#: dakikalar içinde gelir; 7 gün fazlasıyla güvenli bir tavandır.
_IDEMPOTENCY_TTL_SECONDS = 7 * 86_400


class EmailOutcome(StrEnum):
    """Gönderim sonucu — çağıran akış buna göre karar verebilir."""

    SENT = "sent"
    #: Adres bastırma listesinde.
    SUPPRESSED = "suppressed"
    #: Aynı olay için daha önce gönderilmiş.
    DUPLICATE = "duplicate"
    #: Sağlayıcı kabul etmedi (loglandı).
    FAILED = "failed"


async def is_suppressed(session: AsyncSession, email: str) -> bool:
    """Adres bastırma listesinde mi."""
    found = await session.scalar(
        select(EmailSuppression.id).where(EmailSuppression.email == normalize_email(email))
    )
    return found is not None


def _idempotency_key(message: EmailMessage) -> str | None:
    """Tekrar koruması anahtarı: olay + ALICI.

    Alıcı dâhildir çünkü aynı olay bir organizasyonun bütün yöneticilerine gider;
    yalnız olay kullanılsaydı ilkinden sonrakiler "mükerrer" sayılırdı. Adres
    Redis'e açık yazılmaz.
    """
    if message.idempotency_key is None:
        return None
    recipient = hashlib.sha256(normalize_email(message.to).encode("utf-8")).hexdigest()[:16]
    return f"email:sent:{message.idempotency_key}:{recipient}"


async def _release_idempotency(redis: Redis, key: str) -> None:
    """Gönderilemeyen mesajın talebini bırakır; yoksa bildirim 7 gün boyunca kaybolur."""
    try:
        await redis.delete(key)
    except RedisError as exc:
        logger.warning("eposta_tekrar_korumasi_birakilamadi", error=str(exc))


async def _claim_idempotency(redis: Redis, key: str) -> bool:
    """Anahtarı ilk kez talep ediyorsak ``True``.

    Redis erişilemezse **gönderime izin verilir**: tekrar koruması bir
    kolaylıktır, e-postanın hiç gitmemesi ise gerçek bir arızadır.
    """
    try:
        claimed = await redis.set(key, "1", nx=True, ex=_IDEMPOTENCY_TTL_SECONDS)
    except RedisError as exc:
        logger.warning("eposta_tekrar_korumasi_atlandi", error=str(exc))
        return True
    return bool(claimed)


async def send_email(
    message: EmailMessage,
    *,
    provider: EmailProvider,
    settings: Settings,
    session: AsyncSession | None = None,
    redis: Redis | None = None,
    raise_on_error: bool = False,
    manual_retry: bool = False,
) -> EmailOutcome:
    """Kuralları uygulayarak mesajı gönderir; sonucu (``SENT``/…) döndürür."""
    # Bastırmayı yalnız KULLANICININ açıkça istediği gönderim aşar. Sistem
    # kendiliğinden (ör. kayıt sonrası) kalıcı bounce almış bir adrese yeniden
    # denemez: teslim edilemeyeceği kesin bilinen mesajı tekrarlamak, gönderen
    # itibarını düşürür ve kullanıcıya hiçbir fayda sağlamaz.
    if session is not None and not manual_retry and await is_suppressed(session, message.to):
        logger.info(
            "eposta_bastirildi",
            kind=message.kind.value,
            recipient_masked=mask_email(message.to),
        )
        return EmailOutcome.SUPPRESSED

    key = _idempotency_key(message)
    if redis is not None and key is not None and not await _claim_idempotency(redis, key):
        logger.info("eposta_mukerrer_atlandi", kind=message.kind.value)
        return EmailOutcome.DUPLICATE

    try:
        await provider.send(message, sender=settings.email_from)
    except Exception as exc:
        if redis is not None and key is not None:
            await _release_idempotency(redis, key)
        if not isinstance(exc, EmailDeliveryError):
            raise
        logger.warning(
            "eposta_gonderilemedi",
            kind=message.kind.value,
            recipient_masked=mask_email(message.to),
            error=str(exc),
        )
        if raise_on_error:
            raise
        return EmailOutcome.FAILED
    return EmailOutcome.SENT
