"""/api/v1/panel — genel bakış ekranının tek çağrılık özeti.

Panel önceden beş ayrı uçtan besleniyordu: ihale listesi + kullanım + incelemeye
hazır her ihale için ayrı takvim/risk/uygunluk çağrısı. Bu, ihale sayısıyla
büyüyen bir N+1'di ve istemci ilk beş ihaleyle sınırlayarak sorunu maskeliyordu —
yani panel "en yakın teklif tarihi"ni değil, "ilk beş ihalenin en yakın teklif
tarihi"ni gösteriyordu. Bu uç veriyi kiracının TAMAMI üzerinden hesaplar.

Sözleşme notları:
- **Grounding (ADR-0006) korunur:** bulgular kaynak öğeye join'lenir; kaynağa
  bağlanamayan satır panelde de görünmez.
- **Reddedilen bulgular hariçtir:** kullanıcı elemişse panelde yer almaz.
- Yalnız ``review_ready`` ihalelerin bulguları sayılır; analizi süren ihalenin
  yarım çıkarımı "yaklaşan son tarih" diye sunulmamalıdır.
- Tarih sıralaması sunucuda yapılır (``parse_tr_date``); ayrıştırılamayan değerler
  listenin sonuna düşer ve ham metinleriyle gösterilir.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Query
from pydantic import BaseModel
from sqlalchemy import func, select, union_all

from tenderiq_api.dependencies import PrincipalDep, TenantSessionDep
from tenderiq_api.routers.v1.usage import QuotaUsage
from tenderiq_core.billing.plans import PlanTier
from tenderiq_core.dates import parse_tr_date
from tenderiq_core.findings import ComplianceStatus, ReviewStatus, RiskSeverity
from tenderiq_core.models import (
    ComplianceResult,
    Document,
    Job,
    JobStatus,
    ParsedElement,
    Requirement,
    RiskFlag,
    Tender,
    TenderStatus,
    TimelineEvent,
)
from tenderiq_core.services import quota

router = APIRouter(prefix="/panel", tags=["panel"])

# Panel bir çalışma listesi değil, bir ÖZET. Üst sınır hem yanıtı sınırlar hem de
# "ekranda gösterilmeyecek 2.000 satırı taşıma" durumunu engeller.
_MAX_ITEMS = 100

# "Bugün" kullanıcının günüdür: UTC'ye göre alınsaydı gece 00:00-03:00 arasında
# bugünün son teklif tarihi yarınmış gibi sıralanırdı.
_TIMEZONE = ZoneInfo("Europe/Istanbul")


class PanelTenderCounts(BaseModel):
    """İhalelerin duruma göre dağılımı."""

    total: int
    draft: int
    analyzing: int
    review_ready: int
    archived: int


class PanelTenderRef(BaseModel):
    """Panelden ihaleye geçiş için asgari referans."""

    id: uuid.UUID
    title: str


class PanelDeadline(BaseModel):
    """Yaklaşan tarih/süre öğesi — kaynağıyla birlikte."""

    id: uuid.UUID
    tender_id: uuid.UUID
    tender_title: str
    label: str
    value_text: str  # ham metin (kaynağa sadık gösterim)
    due_date: date | None  # ayrıştırılabildiyse; sıralama buna göre
    page: int
    section: str | None


class PanelExposure(BaseModel):
    """Eleme riski taşıyan madde: yüksek risk veya karşılanmayan gereksinim."""

    id: uuid.UUID
    tender_id: uuid.UUID
    tender_title: str
    text: str
    source: Literal["risk", "compliance"]
    review_status: ReviewStatus
    page: int
    section: str | None


class PanelResponse(BaseModel):
    """Genel bakış ekranının tüm verisi."""

    tenders: PanelTenderCounts
    plan: PlanTier
    plan_name: str
    period_end: datetime
    documents: QuotaUsage
    pages: QuotaUsage
    deadlines: list[PanelDeadline]
    exposures: list[PanelExposure]
    in_progress: list[PanelTenderRef]
    #: ``exposures`` kesilmiş listedir; sayaç kesilmemiş toplamı göstermelidir.
    exposures_total: int
    exposure_tenders: int
    #: İncelemeye hazır ama en az bir belgesi işlenememiş ihaleler: bu ihalelerde
    #: "risk yok" denemez.
    incomplete_tenders: int
    #: İncelemeye hazır ama uygunluk değerlendirmesi hiç yapılmamış ihaleler
    #: (belge işlenirken yetkinlik profili tanımlı değildi).
    unassessed_tenders: int


def _deadline_order(due: date | None, today: date) -> tuple[int, int]:
    """Önce gelecek (yakından uzağa), sonra geçmiş (yeniden eskiye), en sonda tarihsiz.

    Geçmiş tarihler başa gelseydi, biriken eski ihaleler yaklaşan son teklif
    tarihini listenin dışına iterdi.
    """
    if due is None:
        return (2, 0)
    if due >= today:
        return (0, due.toordinal())
    return (1, -due.toordinal())


@router.get("", response_model=PanelResponse)
async def get_panel(
    session: TenantSessionDep,
    principal: PrincipalDep,
    limit: int = Query(default=20, ge=1, le=_MAX_ITEMS),
) -> PanelResponse:
    """Aktif kiracının panel özetini tek çağrıda döndürür.

    ``limit`` son tarih ve maruziyet listelerinin her birine ayrı ayrı uygulanır.
    """
    today = datetime.now(_TIMEZONE).date()
    counts_result = await session.execute(
        select(Tender.status, func.count()).group_by(Tender.status)
    )
    by_status: dict[TenderStatus, int] = dict(counts_result.all())
    counts = PanelTenderCounts(
        total=sum(by_status.values()),
        draft=by_status.get(TenderStatus.DRAFT, 0),
        analyzing=by_status.get(TenderStatus.ANALYZING, 0),
        review_ready=by_status.get(TenderStatus.REVIEW_READY, 0),
        archived=by_status.get(TenderStatus.ARCHIVED, 0),
    )

    snapshot = await quota.compute_usage(session, principal.tenant_id)

    in_progress_result = await session.execute(
        select(Tender.id, Tender.title)
        .where(Tender.status == TenderStatus.ANALYZING)
        .order_by(Tender.created_at.desc())
        .limit(limit)
    )
    in_progress = [
        PanelTenderRef(id=row_id, title=title) for row_id, title in in_progress_result.all()
    ]

    # --- Son tarihler -------------------------------------------------------
    # Sıralama ham metnin ayrıştırılmasına bağlı olduğundan LIMIT'i SQL'de
    # uygulayamayız: önce kesip sonra sıralamak, kesilen ihalenin yarınki son
    # teklif tarihini sessizce düşürürdü. Hepsi okunur, sıralanır, sonra kesilir.
    deadline_rows = await session.execute(
        select(TimelineEvent, ParsedElement, Tender.title)
        .join(ParsedElement, TimelineEvent.source_element_id == ParsedElement.id)
        .join(Tender, TimelineEvent.tender_id == Tender.id)
        .join(Document, TimelineEvent.document_id == Document.id)  # silinen belge elenir
        .where(
            Tender.status == TenderStatus.REVIEW_READY,
            TimelineEvent.review_status != ReviewStatus.REJECTED,
        )
        .order_by(TimelineEvent.tender_id, TimelineEvent.seq)
    )
    deadlines = [
        PanelDeadline(
            id=event.id,
            tender_id=event.tender_id,
            tender_title=title,
            label=event.label,
            value_text=event.value_text,
            due_date=parse_tr_date(event.value_text),
            page=element.page,
            section=element.section,
        )
        for event, element, title in deadline_rows.all()
    ]
    deadlines.sort(key=lambda item: _deadline_order(item.due_date, today))
    deadlines = deadlines[:limit]

    # --- Maruziyet ----------------------------------------------------------
    risk_rows = await session.execute(
        select(RiskFlag, ParsedElement, Tender.title)
        .join(ParsedElement, RiskFlag.source_element_id == ParsedElement.id)
        .join(Tender, RiskFlag.tender_id == Tender.id)
        .join(Document, RiskFlag.document_id == Document.id)
        .where(
            Tender.status == TenderStatus.REVIEW_READY,
            RiskFlag.severity == RiskSeverity.HIGH,
            RiskFlag.review_status != ReviewStatus.REJECTED,
        )
        .order_by(RiskFlag.tender_id, RiskFlag.seq)
        .limit(_MAX_ITEMS)
    )
    compliance_rows = await session.execute(
        select(ComplianceResult, ParsedElement, Tender.title)
        .join(ParsedElement, ComplianceResult.source_element_id == ParsedElement.id)
        .join(Tender, ComplianceResult.tender_id == Tender.id)
        .join(Document, ComplianceResult.document_id == Document.id)
        .where(
            Tender.status == TenderStatus.REVIEW_READY,
            ComplianceResult.status == ComplianceStatus.UNMET,
            ComplianceResult.review_status != ReviewStatus.REJECTED,
        )
        .order_by(ComplianceResult.tender_id, ComplianceResult.seq)
        .limit(_MAX_ITEMS)
    )

    # Karşılanmayan gereksinim sözleşme riskinden ÖNCE gelir: eleme sebebi odur.
    exposures = [
        PanelExposure(
            id=row.id,
            tender_id=row.tender_id,
            tender_title=title,
            text=row.requirement_text,
            source="compliance",
            review_status=row.review_status,
            page=element.page,
            section=element.section,
        )
        for row, element, title in compliance_rows.all()
    ]
    exposures += [
        PanelExposure(
            id=row.id,
            tender_id=row.tender_id,
            tender_title=title,
            text=row.text,
            source="risk",
            review_status=row.review_status,
            page=element.page,
            section=element.section,
        )
        for row, element, title in risk_rows.all()
    ]
    exposures = exposures[:limit]

    risk_scope = (
        Tender.status == TenderStatus.REVIEW_READY,
        RiskFlag.severity == RiskSeverity.HIGH,
        RiskFlag.review_status != ReviewStatus.REJECTED,
        RiskFlag.source_element_id.is_not(None),
    )
    unmet_scope = (
        Tender.status == TenderStatus.REVIEW_READY,
        ComplianceResult.status == ComplianceStatus.UNMET,
        ComplianceResult.review_status != ReviewStatus.REJECTED,
        ComplianceResult.source_element_id.is_not(None),
    )
    exposure_counts = (
        union_all(
            select(RiskFlag.tender_id.label("tender_id"))
            .join(Tender, RiskFlag.tender_id == Tender.id)
            .join(Document, RiskFlag.document_id == Document.id)
            .where(*risk_scope),
            select(ComplianceResult.tender_id.label("tender_id"))
            .join(Tender, ComplianceResult.tender_id == Tender.id)
            .join(Document, ComplianceResult.document_id == Document.id)
            .where(*unmet_scope),
        )
    ).subquery()
    exposures_total, exposure_tenders = (
        await session.execute(
            select(func.count(), func.count(func.distinct(exposure_counts.c.tender_id)))
        )
    ).one()

    latest_jobs = (
        select(Document.tender_id, Job.status)
        .join(Job, Job.document_id == Document.id)
        .distinct(Document.id)
        .order_by(Document.id, Job.created_at.desc())
    ).subquery()
    incomplete_tenders = await session.scalar(
        select(func.count(func.distinct(latest_jobs.c.tender_id)))
        .join(Tender, Tender.id == latest_jobs.c.tender_id)
        .where(Tender.status == TenderStatus.REVIEW_READY, latest_jobs.c.status == JobStatus.FAILED)
    )
    unassessed_tenders = await session.scalar(
        select(func.count())
        .select_from(Tender)
        .where(
            Tender.status == TenderStatus.REVIEW_READY,
            ~select(ComplianceResult.id).where(ComplianceResult.tender_id == Tender.id).exists(),
            # Gereksinim yoksa değerlendirilecek bir şey de yoktur.
            select(Requirement.id).where(Requirement.tender_id == Tender.id).exists(),
        )
    )

    return PanelResponse(
        tenders=counts,
        plan=snapshot.plan.tier,
        plan_name=snapshot.plan.display_name,
        period_end=snapshot.period_end,
        documents=QuotaUsage(used=snapshot.documents_used, limit=snapshot.plan.documents_per_month),
        pages=QuotaUsage(used=snapshot.pages_used, limit=snapshot.plan.pages_per_month),
        deadlines=deadlines,
        exposures=exposures,
        in_progress=in_progress,
        exposures_total=exposures_total,
        exposure_tenders=exposure_tenders,
        incomplete_tenders=incomplete_tenders or 0,
        unassessed_tenders=unassessed_tenders or 0,
    )
