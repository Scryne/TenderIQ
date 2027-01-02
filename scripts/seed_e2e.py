"""E2E test verisi tohumlar: incelemeye-hazır bir ihale + tohumlanmış bulgular.

Playwright E2E'si (``apps/web/e2e``) için deterministik, taşınabilir bir başlangıç
durumu kurar: bilinen parolalı bir admin kullanıcı + incele→onayla→export akışının
gerektirdiği bulgular (2 gereksinim + 1 risk, hepsi kaynağa bağlı [grounded]).

Uygulamanın ``DATABASE_URL``'ini (RLS'ye tabi ``tenderiq_app`` rolü) kullanır; tam
yığın ayaktayken (``docker compose up``) çalıştırılır:

    uv run python scripts/seed_e2e.py

Çıktı: kiracı/ihale kimlikleri + giriş bilgileri (E2E bunları ``E2E_*`` ortam
değişkenlerinden okur; script varsayılanlarla eşleşir). Yeniden çalıştırmak
güvenlidir (idempotent): var olan kayıtlar yeniden kullanılır.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select, update
from sqlalchemy.orm import Session, sessionmaker

from tenderiq_core.db import (
    create_sync_engine,
    create_sync_session_factory,
    set_tenant_context_sync,
)
from tenderiq_core.findings import (
    GroundingResolution,
    RequirementKind,
    ReviewStatus,
    RiskCategory,
    RiskSeverity,
)
from tenderiq_core.models import (
    DeadLetterKind,
    Document,
    DocumentKind,
    DocumentStatus,
    Job,
    JobStatus,
    Membership,
    Organization,
    ParsedElement,
    Requirement,
    RiskFlag,
    Role,
    Tender,
    TenderStatus,
    User,
    WebhookDeadLetter,
)
from tenderiq_core.parsing.types import ElementKind, ParseSource
from tenderiq_core.security.passwords import hash_password

# E2E ile paylaşılan sabitler (apps/web/e2e/review-export.spec.ts ile eşleşir).
# `.local` özel-kullanım TLD'sidir: `EmailStr` onu REDDEDER ve bu hesapla
# API'den giriş yapılamaz (E2E sessizce kırılır). Gerçek biçimli bir alan adı
# kullanılır; adres yine hiçbir yere gönderilmez (EMAIL_PROVIDER=memory).
E2E_EMAIL = "e2e@tenderiq-e2e.com"
E2E_PASSWORD = "e2e-password-123"  # noqa: S105  (yalnız yerel E2E tohum parolası)
E2E_ORG_NAME = "E2E Test Org"
E2E_ORG_SLUG = "tiq-e2e"
E2E_TENDER_TITLE = "E2E İnceleme İhalesi"
# İzleyici rolü ve çalışma alanı değiştirme (e2e/roller-ve-eksik-analiz.spec.ts).
E2E_VIEWER_EMAIL = "izleyici@tenderiq-e2e.com"
E2E_SECOND_ORG_NAME = "E2E İkinci Org"
E2E_SECOND_ORG_SLUG = "tiq-e2e-ikinci"
E2E_PARTIAL_TENDER_TITLE = "E2E Eksik Analiz İhalesi"
# Belge ve ihale silme (e2e/silme-ve-geri-alma.spec.ts).
E2E_DELETE_TENDER_TITLE = "E2E Silme İhalesi"
QUOTE = "Yüklenici tüm idari maddeleri eksiksiz karşılamak zorundadır."


def _seed_identity(factory: sessionmaker[Session]) -> tuple[uuid.UUID, uuid.UUID]:
    """Org + admin kullanıcı + üyelik (RLS'siz kimlik tabloları). (tenant_id, user_id)."""
    with factory() as session, session.begin():
        org = session.scalar(select(Organization).where(Organization.slug == E2E_ORG_SLUG))
        if org is None:
            org = Organization(name=E2E_ORG_NAME, slug=E2E_ORG_SLUG)
            session.add(org)
            session.flush()
        user = session.scalar(select(User).where(User.email == E2E_EMAIL))
        if user is None:
            user = User(
                email=E2E_EMAIL,
                full_name="E2E Test Kullanıcısı",
                hashed_password=hash_password(E2E_PASSWORD),
                email_verified=True,
            )
            session.add(user)
            session.flush()
        membership = session.scalar(
            select(Membership).where(
                Membership.user_id == user.id, Membership.organization_id == org.id
            )
        )
        if membership is None:
            session.add(Membership(user_id=user.id, organization_id=org.id, role=Role.ADMIN))
        return org.id, user.id


def _reset_review_state(session: Session, tender_id: uuid.UUID) -> None:
    """Tohumlanan bulguları incelenmemiş hâle döndürür (E2E tekrar koşabilsin)."""
    for model in (Requirement, RiskFlag):
        session.execute(
            update(model)
            .where(model.tender_id == tender_id)
            .values(review_status=ReviewStatus.PENDING, reviewed_by=None, reviewed_at=None)
        )


def _seed_findings(
    factory: sessionmaker[Session], tenant_id: uuid.UUID, user_id: uuid.UUID
) -> uuid.UUID:
    """İncelemeye-hazır ihale + doküman + parsed element + bulgular. tender_id döner."""
    with factory() as session, session.begin():
        set_tenant_context_sync(session, tenant_id)
        tender = session.scalar(select(Tender).where(Tender.title == E2E_TENDER_TITLE))
        if tender is not None:
            existing = session.scalar(select(Requirement).where(Requirement.tender_id == tender.id))
            if existing is not None:
                # Zaten tohumlanmış — ama inceleme DURUMU sıfırlanır.
                #
                # E2E "bulguyu onayla"yı tıklıyor ve onay kalıcı: onay butonu
                # yalnız incelenmemiş bulguda görünür. Sıfırlanmazsa tohum
                # betiği ikinci koşuda hiçbir şey yapmaz, buton hiç çıkmaz ve
                # test "öğe bulunamadı" ile düşer — yani veri kalıntısı yüzünden
                # kırılan, sebebi görünmeyen bir test. Tohum "istenen duruma
                # getirir", "yoksa oluşturur" değil.
                _reset_review_state(session, tender.id)
                return tender.id
        else:
            tender = Tender(
                tenant_id=tenant_id,
                title=E2E_TENDER_TITLE,
                status=TenderStatus.REVIEW_READY,
                created_by=user_id,
            )
            session.add(tender)
            session.flush()

        document = Document(
            tenant_id=tenant_id,
            tender_id=tender.id,
            filename="sartname.pdf",
            content_type="application/pdf",
            storage_key=f"{tenant_id}/{tender.id}/{uuid.uuid4()}/sartname.pdf",
            kind=DocumentKind.ADMINISTRATIVE,
            status=DocumentStatus.UPLOADED,
            size_bytes=2048,
        )
        session.add(document)
        session.flush()

        element = ParsedElement(
            tenant_id=tenant_id,
            document_id=document.id,
            seq=0,
            page=4,
            kind=ElementKind.PARAGRAPH,
            source=ParseSource.DIGITAL,
            text=QUOTE,
            section="Madde 7.2",
            bbox_x0=72.0,
            bbox_y0=120.0,
            bbox_x1=480.0,
            bbox_y1=150.0,
        )
        session.add(element)
        session.flush()

        common = {
            "tenant_id": tenant_id,
            "tender_id": tender.id,
            "document_id": document.id,
            "source_element_id": element.id,
            "grounding_resolution": GroundingResolution.ELEMENT,
            "source_quote": QUOTE,
        }
        session.add(
            Requirement(
                seq=0,
                text="Yüklenici tüm idari maddeleri karşılamalıdır.",
                kind=RequirementKind.ADMINISTRATIVE,
                is_mandatory=True,
                **common,
            )
        )
        session.add(
            Requirement(
                seq=1,
                text="Geçici teminat mektubu sunulmalıdır.",
                kind=RequirementKind.FINANCIAL,
                is_mandatory=True,
                **common,
            )
        )
        session.add(
            RiskFlag(
                seq=0,
                text="Gecikme cezası oranı yüksektir.",
                severity=RiskSeverity.HIGH,
                category=RiskCategory.PENALTY,
                **common,
            )
        )
        return tender.id


def _seed_viewer(factory: sessionmaker[Session], tenant_id: uuid.UUID) -> uuid.UUID:
    """Ana organizasyonda izleyici, ikinci (boş) organizasyonda yönetici olan kullanıcı."""
    with factory() as session, session.begin():
        second = session.scalar(
            select(Organization).where(Organization.slug == E2E_SECOND_ORG_SLUG)
        )
        if second is None:
            second = Organization(name=E2E_SECOND_ORG_NAME, slug=E2E_SECOND_ORG_SLUG)
            session.add(second)
        viewer = session.scalar(select(User).where(User.email == E2E_VIEWER_EMAIL))
        if viewer is None:
            viewer = User(
                email=E2E_VIEWER_EMAIL,
                full_name="E2E İzleyici",
                hashed_password=hash_password(E2E_PASSWORD),
                email_verified=True,
            )
            session.add(viewer)
        session.flush()
        for organization_id, role in ((tenant_id, Role.VIEWER), (second.id, Role.ADMIN)):
            exists = session.scalar(
                select(Membership).where(
                    Membership.user_id == viewer.id,
                    Membership.organization_id == organization_id,
                )
            )
            if exists is None:
                session.add(
                    Membership(user_id=viewer.id, organization_id=organization_id, role=role)
                )
                session.flush()
        return second.id


def _seed_partial_tender(
    factory: sessionmaker[Session], tenant_id: uuid.UUID, user_id: uuid.UUID
) -> None:
    """Bir belgesi işlenmiş, bir belgesi işlenememiş, bir bulgusu kaynaksız ihale."""
    with factory() as session, session.begin():
        set_tenant_context_sync(session, tenant_id)
        if session.scalar(select(Tender).where(Tender.title == E2E_PARTIAL_TENDER_TITLE)):
            return
        tender = Tender(
            tenant_id=tenant_id,
            title=E2E_PARTIAL_TENDER_TITLE,
            status=TenderStatus.REVIEW_READY,
            created_by=user_id,
        )
        session.add(tender)
        session.flush()
        documents: dict[str, Document] = {}
        for filename, status, error in (
            ("idari-tamam.docx", JobStatus.REVIEW_READY, None),
            (
                "teknik-bozuk.docx",
                JobStatus.FAILED,
                "Belge okunamadı; bozulmamış bir kopya yükleyin.",
            ),
        ):
            document = Document(
                tenant_id=tenant_id,
                tender_id=tender.id,
                filename=filename,
                content_type=(
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                ),
                storage_key=f"{tenant_id}/{tender.id}/{uuid.uuid4()}/{filename}",
                kind=DocumentKind.OTHER,
                status=DocumentStatus.UPLOADED,
                size_bytes=2048,
            )
            session.add(document)
            session.flush()
            session.add(
                Job(
                    tenant_id=tenant_id,
                    document_id=document.id,
                    status=status,
                    error_message=error,
                )
            )
            documents[filename] = document
        session.add(
            Requirement(
                tenant_id=tenant_id,
                tender_id=tender.id,
                document_id=documents["idari-tamam.docx"].id,
                seq=0,
                text="Kaynağı bulunamayan madde.",
                kind=RequirementKind.TECHNICAL,
                is_mandatory=True,
                grounding_resolution=GroundingResolution.UNGROUNDED,
                source_quote="Şartnamede geçmeyen bir alıntı.",
            )
        )


def _seed_delete_tender(
    factory: sessionmaker[Session], tenant_id: uuid.UUID, user_id: uuid.UUID
) -> None:
    """İki belgeli ihale; önceki koşuda silinen belge ve ihale yerine yenisi açılır."""
    with factory() as session, session.begin():
        set_tenant_context_sync(session, tenant_id)
        previous = session.scalars(
            select(Tender)
            .where(Tender.title == E2E_DELETE_TENDER_TITLE)
            .execution_options(include_deleted=True)
        ).all()
        for tender in previous:
            tender.title = f"{E2E_DELETE_TENDER_TITLE} (eski {tender.id})"
            tender.deleted_at = tender.deleted_at or datetime.now(UTC)
        tender = Tender(
            tenant_id=tenant_id,
            title=E2E_DELETE_TENDER_TITLE,
            status=TenderStatus.REVIEW_READY,
            created_by=user_id,
        )
        session.add(tender)
        session.flush()
        for filename in ("kalacak.pdf", "silinecek.pdf"):
            document = Document(
                tenant_id=tenant_id,
                tender_id=tender.id,
                filename=filename,
                content_type="application/pdf",
                storage_key=f"{tenant_id}/{tender.id}/{uuid.uuid4()}/{filename}",
                kind=DocumentKind.OTHER,
                status=DocumentStatus.UPLOADED,
                size_bytes=2048,
            )
            session.add(document)
            session.flush()
            session.add(
                Job(tenant_id=tenant_id, document_id=document.id, status=JobStatus.REVIEW_READY)
            )


def _seed_dead_letter(factory: sessionmaker[Session], tenant_id: uuid.UUID) -> None:
    """Uygulanamamış bir ödeme olayı. Kuyruk satırı silinemez; her koşuda yenisi eklenir."""
    event_id = f"e2e_seed_{uuid.uuid4()}"
    now = datetime.now(UTC)
    with factory() as session, session.begin():
        session.add(
            WebhookDeadLetter(
                tenant_id=tenant_id,
                provider="fake",
                event_id=event_id,
                event_type="subscription.activated",
                signature_valid=True,
                kind=DeadLetterKind.TRANSIENT,
                error="Veritabanı geçici olarak yanıt vermedi.",
                payload={
                    "event_id": event_id,
                    "event_type": "subscription.activated",
                    "tenant_id": str(tenant_id),
                    "plan": "pro",
                    "status": "active",
                    "occurred_at": now.isoformat(),
                },
                last_attempt_at=now,
            )
        )


def main() -> None:
    engine = create_sync_engine()
    factory = create_sync_session_factory(engine)
    tenant_id, user_id = _seed_identity(factory)
    second_id = _seed_viewer(factory, tenant_id)
    _seed_dead_letter(factory, second_id)
    _seed_delete_tender(factory, tenant_id, user_id)
    # Eksik ihale ÖNCE: liste en yeniden sıralı, CSP ve Lighthouse ilk ihaleyi
    # açıyor ve onların PDF'li ihaleyi ölçmesi gerekiyor.
    _seed_partial_tender(factory, tenant_id, user_id)
    tender_id = _seed_findings(factory, tenant_id, user_id)
    engine.dispose()

    print("E2E tohumlama tamam.")
    print(f"  E2E_EMAIL={E2E_EMAIL}")
    print(f"  E2E_PASSWORD={E2E_PASSWORD}")
    print(f"  tenant_id={tenant_id}")
    print(f"  tender_id={tender_id}")


if __name__ == "__main__":
    main()
