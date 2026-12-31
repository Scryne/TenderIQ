"""İhale durumunun belgelerinin işlerinden türetilmesi.

İhale durumu önceden yalnız başarı yolunda ilerliyordu: ilk biten belge ihaleyi
``review_ready`` yapıyor (diğerleri sürerken), hiçbir belge bitmezse ihale sonsuza
dek ``analyzing`` kalıyordu. Kural tek yerde:

- süren iş varsa ``analyzing``,
- süren iş yok ve en az bir belge bittiyse ``review_ready``,
- süren iş yok ve hiçbir belge bitmediyse ``draft`` (incelenecek bir şey yok).

``review_ready`` ihale geri alınmaz: sonradan eklenen belge işlenirken mevcut
incelemeye erişim sürer; eksik belge analiz özetinde ayrıca bildirilir.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from tenderiq_core.models import Document, Job, JobStatus, Tender, TenderStatus
from tenderiq_core.models.job import TERMINAL_JOB_STATUSES

__all__ = ["settle_tender_status"]


def settle_tender_status(session: Session, tender_id: uuid.UUID) -> None:
    """``analyzing`` ihaleyi, süren işi kalmadıysa son durumuna geçirir.

    İhale satırı kilitlenir: aynı anda biten iki belge birbirini "sürüyor" görüp
    ihaleyi analizde bırakamaz. Kiracı bağlamlı bir transaction içinde çağrılır.
    """
    session.flush()
    tender = session.get(Tender, tender_id, with_for_update=True)
    if tender is None or tender.status is not TenderStatus.ANALYZING:
        return
    rows = session.execute(
        select(Job.document_id, Job.status)
        .join(Document, Job.document_id == Document.id)
        .where(Document.tender_id == tender_id)
        .order_by(Job.created_at)
    ).all()
    latest = {row.document_id: row.status for row in rows}
    if any(status not in TERMINAL_JOB_STATUSES for status in latest.values()):
        return
    finished = JobStatus.REVIEW_READY in latest.values()
    tender.status = TenderStatus.REVIEW_READY if finished else TenderStatus.DRAFT
