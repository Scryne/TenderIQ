"""Worker DB erişimi — senkron engine/session (RLS'ye tabi app rolüyle bağlanır)."""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker

from tenderiq_core.db import (
    create_sync_engine,
    create_sync_session_factory,
    set_tenant_context_sync,
)
from tenderiq_core.logging import get_logger

logger = get_logger("tenderiq.worker.db")

_engine: Engine | None = None
_factory: sessionmaker[Session] | None = None


def get_session_factory() -> sessionmaker[Session]:
    """Süreç başına tek (tembel) senkron session fabrikası döndürür."""
    global _engine, _factory
    if _factory is None:
        _engine = create_sync_engine()
        _factory = create_sync_session_factory(_engine)
    return _factory


@contextmanager
def tenant_session(tenant_id: uuid.UUID) -> Iterator[Session]:
    """RLS kiracı bağlamı kurulu, transaction'lı bir oturum açar (çıkışta commit)."""
    factory = get_session_factory()
    with factory() as session, session.begin():
        set_tenant_context_sync(session, tenant_id)
        yield session


@contextmanager
def job_lock(job_id: uuid.UUID) -> Iterator[bool]:
    """İşi tek yürütücüye ayırır; başkası yürütüyorsa ``False`` verir.

    Aynı iş kuyruğa iki kez düşebilir (tamamlama isteğinin tekrarı, broker'ın yeniden
    teslimi, süpürücü). Fazlar tek tek idempotenttir ama YAN YANA koşunca ücretli LLM
    çağrıları ikiye katlanır ve durum geçişleri çakışır. Kilit Postgres'te transaction
    ömürlüdür: worker ölürse bağlantıyla birlikte düşer, bayat kilit kalmaz.
    """
    get_session_factory()
    assert _engine is not None  # noqa: S101 - fabrika motoru da kurar
    connection = _engine.connect()
    try:
        yield bool(
            connection.scalar(
                text("SELECT pg_try_advisory_xact_lock(hashtextextended(:key, 0))"),
                {"key": f"job:{job_id}"},
            )
        )
    finally:
        try:
            connection.close()
        except Exception:  # kopan bağlantı kilidi zaten bırakmıştır; iş sonucu bozulmasın
            logger.warning("is_kilidi_birakilamadi", job_id=str(job_id), exc_info=True)
