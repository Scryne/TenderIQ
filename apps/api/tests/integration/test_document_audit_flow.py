"""Belge yükleme, kota, işleme hattı ve panelin yarış/kısmi sonuç davranışları.

Denetimde (2026-12-30) bulunan hataların regresyonu. Pipeline sahte depo, parser,
embedder ve LLM ile koşar; veritabanı, kilitler ve satır güvenliği gerçektir.
"""

from __future__ import annotations

import asyncio
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text, update

import tenderiq_worker.db as worker_db
import tenderiq_worker.parsing as worker_parsing
from tenderiq_api.routers.v1 import documents as documents_router
from tenderiq_api.routers.v1 import panel as panel_module
from tenderiq_core.billing.plans import PlanTier
from tenderiq_core.llm import LLMRefusalError
from tenderiq_core.models import (
    JobStatus,
    ParsedElement,
    Subscription,
    TimelineEvent,
    UsageRecord,
)
from tenderiq_core.services import billing as billing_service
from tenderiq_core.services.llm_budget import LlmBudgetExceededError
from tenderiq_core.storage import verified_storage_key
from tenderiq_worker.tasks import documents as tasks

from .test_upload_pipeline_flow import (
    PDF_BYTES,
    FakeStorage,
    _auth,
    _register_and_login,
    pipeline_client,  # noqa: F401 - fixture
)

pytestmark = pytest.mark.integration

Pipeline = tuple[TestClient, FakeStorage, list[tuple]]


class Env:
    """Bir kiracı + bir ihale; belge ekleme ve hattı koşturma kısayolları."""

    def __init__(self, pipeline: Pipeline) -> None:
        self.client, self.storage, self.enqueued = pipeline
        suffix = uuid.uuid4().hex[:8]
        tenant, self.token = _register_and_login(
            self.client, slug=f"bel-{suffix}", email=f"bel-{suffix}@example.com"
        )
        self.tenant_id = uuid.UUID(tenant)
        self.headers = _auth(self.token)
        self.tender_id = self.client.post(
            "/api/v1/tenders", json={"title": "Denetim"}, headers=self.headers
        ).json()["id"]

    def create(self, name: str = "sartname.pdf") -> dict[str, Any]:
        response = self.client.post(
            f"/api/v1/tenders/{self.tender_id}/documents",
            json={"filename": name, "content_type": "application/pdf"},
            headers=self.headers,
        )
        assert response.status_code == 201, response.text
        return response.json()

    def complete(self, document_id: str) -> Any:
        return self.client.post(f"/api/v1/documents/{document_id}/complete", headers=self.headers)

    def upload(self, name: str = "sartname.pdf") -> tuple[str, uuid.UUID]:
        created = self.create(name)
        self.storage.objects[created["storage_key"]] = PDF_BYTES
        response = self.complete(created["document"]["id"])
        assert response.status_code == 200, response.text
        return created["document"]["id"], uuid.UUID(response.json()["job"]["id"])

    def get(self, path: str) -> Any:
        response = self.client.get(f"/api/v1/{path}", headers=self.headers)
        assert response.status_code == 200, response.text
        return response.json()

    def tender_status(self) -> str:
        return str(self.get(f"tenders/{self.tender_id}")["status"])

    def run(self, job_id: uuid.UUID) -> str:
        return tasks._run_pipeline(job_id, self.tenant_id)

    def process(self, job_id: uuid.UUID) -> Any:
        """Celery task'ını (hata yoluyla birlikte) süreç içinde koşturur."""
        return tasks.process_document.apply(
            kwargs={"job_id": str(job_id), "tenant_id": str(self.tenant_id)}
        )


@pytest.fixture
def env(pipeline_client: Pipeline) -> Env:  # noqa: F811
    return Env(pipeline_client)


def _fail_parsing(monkeypatch: pytest.MonkeyPatch, exc: Exception) -> list[int]:
    calls: list[int] = []

    def _handler(job: uuid.UUID, tenant: uuid.UUID) -> None:
        calls.append(1)
        raise exc

    monkeypatch.setitem(tasks._PHASE_HANDLERS, JobStatus.PARSING, _handler)
    return calls


# ── Yükleme güvenliği ───────────────────────────────────────────────────────


def test_dogrulamadan_sonra_yukleme_adresine_yazilan_dosya_islenmez(env: Env) -> None:
    """İmzalı URL doğrulamadan sonra da geçerlidir; belge değiştirilememeli."""
    created = env.create()
    upload_key = created["storage_key"]
    env.storage.objects[upload_key] = PDF_BYTES
    assert env.complete(created["document"]["id"]).status_code == 200

    env.storage.objects[upload_key] = b"MZ kotu icerik"  # aynı imzalı URL ile ikinci PUT
    url = env.get(f"documents/{created['document']['id']}/file")["url"]
    served = url.removeprefix("https://fake-storage.local/").removesuffix("?get")
    assert served == verified_storage_key(upload_key)
    assert env.storage.objects[served] == PDF_BYTES


def test_kopyalama_sirasinda_degistirilen_dosya_reddedilir(
    env: Env, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Denetim, kopyalanan hâl üzerinde yapılır (ilk bakış ile kopya arası yarış)."""
    created = env.create()
    env.storage.objects[created["storage_key"]] = PDF_BYTES
    original = env.storage.copy_object

    def _swap(source: str, target: str) -> None:
        env.storage.objects[source] = b"MZ kotu icerik"
        original(source, target)

    monkeypatch.setattr(env.storage, "copy_object", _swap)
    assert env.complete(created["document"]["id"]).status_code == 400
    assert env.storage.objects == {}, "reddedilen dosyanın hiçbir kopyası kalmamalı"


def test_kuyruk_erisilemezse_yukleme_basarisiz_gorunmez(env: Env) -> None:
    created = env.create()
    env.storage.objects[created["storage_key"]] = PDF_BYTES

    def _broken(job_id: uuid.UUID, tenant_id: uuid.UUID) -> None:
        raise ConnectionError("redis yok")

    env.client.app.state.enqueue_document_job = _broken  # type: ignore[attr-defined]
    response = env.complete(created["document"]["id"])
    assert response.status_code == 200, response.text
    assert response.json()["job"]["status"] == "queued"


# ── Kota yarışı ─────────────────────────────────────────────────────────────


def test_eszamanli_tamamlamalar_belge_kotasini_asamaz(
    env: Env, monkeypatch: pytest.MonkeyPatch
) -> None:
    documents = [env.create(f"{i}.pdf") for i in range(4)]
    for created in documents:
        env.storage.objects[created["storage_key"]] = PDF_BYTES
    limit = env.get("usage")["documents"]["limit"]
    with worker_db.tenant_session(env.tenant_id) as session:
        for _ in range(limit - 1):  # tek boş yer kalsın
            session.add(UsageRecord(tenant_id=env.tenant_id, document_id=None, pages=0))

    # Say–yaz aralığını açar: kilit yoksa dördü de aynı boş yeri görür.
    enforce = documents_router.quota.enforce_document_quota

    async def _slow_enforce(*args: Any, **kwargs: Any) -> Any:
        usage = await enforce(*args, **kwargs)
        await asyncio.sleep(0.5)
        return usage

    monkeypatch.setattr(documents_router.quota, "enforce_document_quota", _slow_enforce)
    with ThreadPoolExecutor(4) as pool:
        codes = list(pool.map(lambda d: env.complete(d["document"]["id"]).status_code, documents))

    assert sorted(codes) == [200, 402, 402, 402]
    assert env.get("usage")["documents"]["used"] == limit


# ── İşin tek yürütücüsü ve ihale durumu ─────────────────────────────────────


def test_ayni_is_iki_kez_teslim_edilince_bir_kez_islenir(
    env: Env, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, job_id = env.upload()
    started, release = threading.Event(), threading.Event()
    calls: list[int] = []

    def _slow(job: uuid.UUID, tenant: uuid.UUID) -> None:
        calls.append(1)
        started.set()
        assert release.wait(20)
        tasks._parse_document(job, tenant)

    monkeypatch.setitem(tasks._PHASE_HANDLERS, JobStatus.PARSING, _slow)
    with ThreadPoolExecutor(1) as pool:
        first = pool.submit(env.run, job_id)
        assert started.wait(20)
        try:
            assert env.run(job_id) == "already_running"
        finally:
            release.set()
        assert first.result(30) == "review_ready"
    assert len(calls) == 1


def test_ihale_son_belge_bitmeden_incelemeye_acilmaz(env: Env) -> None:
    _, first = env.upload("idari.pdf")
    _, second = env.upload("teknik.pdf")

    assert env.run(first) == "review_ready"
    assert env.tender_status() == "analyzing"
    analysis = env.get(f"tenders/{env.tender_id}/analysis")
    assert analysis["complete"] is False
    assert [d["job_status"] for d in analysis["documents"]] == ["review_ready", "queued"]

    assert env.run(second) == "review_ready"
    assert env.tender_status() == "review_ready"


def test_basarisiz_belge_analizi_takmaz_ve_gorunur_kalir(
    env: Env, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, good = env.upload("idari.pdf")
    _, bad = env.upload("teknik.pdf")
    assert env.run(good) == "review_ready"

    calls = _fail_parsing(monkeypatch, LLMRefusalError("iç ayrıntı"))
    assert env.process(bad).failed()
    assert len(calls) == 1, "kalıcı hata yeniden denenmemeli"

    assert env.tender_status() == "review_ready"
    failed = next(
        d
        for d in env.get(f"tenders/{env.tender_id}/analysis")["documents"]
        if d["filename"] == "teknik.pdf"
    )
    assert failed["job_status"] == "failed"
    assert "reddetti" in failed["error_message"]


def test_hicbir_belge_islenemezse_ihale_analizde_kalmaz(
    env: Env, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, job_id = env.upload()
    _fail_parsing(
        monkeypatch,
        LlmBudgetExceededError(
            spent_micros=1, limit_micros=1, period_end=datetime(2027, 1, 1, tzinfo=UTC)
        ),
    )
    env.process(job_id)
    assert env.tender_status() == "draft"
    message = env.get(f"jobs/{job_id}")["error_message"]
    assert "bütçesi doldu" in message
    assert "01.01.2027" in message


def test_beklenmeyen_hatanin_ham_metni_kullaniciya_gitmez(
    env: Env, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, job_id = env.upload()
    calls = _fail_parsing(monkeypatch, RuntimeError("postgresql://ic-adres:5432 parola"))
    monkeypatch.setattr(tasks, "_backoff_seconds", lambda retries: 0)
    env.process(job_id)
    assert len(calls) == tasks._MAX_RETRIES + 1
    job = env.get(f"jobs/{job_id}")
    assert job["status"] == "failed"
    assert "ic-adres" not in job["error_message"]
    assert "RuntimeError" not in job["error_message"]


def test_silinen_belgenin_isi_yeniden_denenmez(env: Env) -> None:
    document_id, job_id = env.upload()
    assert (
        env.client.delete(f"/api/v1/documents/{document_id}", headers=env.headers).status_code
        == 204
    )
    assert env.process(job_id).result == "document_gone"
    assert "silindiği" in env.get(f"jobs/{job_id}")["error_message"]


def test_beklenen_son_belge_silinince_ihale_incelemeye_gecer(env: Env) -> None:
    _, first = env.upload("idari.pdf")
    pending, _ = env.upload("yanlis.pdf")
    env.run(first)
    assert env.tender_status() == "analyzing"
    env.client.delete(f"/api/v1/documents/{pending}", headers=env.headers)
    assert env.tender_status() == "review_ready"


# ── Kısmi sonucun görünürlüğü ───────────────────────────────────────────────


def test_gizlenen_bulgu_sayilir_ve_raporda_belirtilir(env: Env) -> None:
    _, job_id = env.upload("idari.pdf")
    env.run(job_id)

    # Sahte LLM'in iki gereksiniminden birinin alıntısı uydurma: listede yok.
    assert len(env.get(f"tenders/{env.tender_id}/requirements")) == 1
    analysis = env.get(f"tenders/{env.tender_id}/analysis")
    assert analysis["complete"] is False
    assert analysis["documents"][0]["unverified_findings"] == 1

    exported = env.client.post(
        f"/api/v1/tenders/{env.tender_id}/export",
        json={"format": "xlsx", "include_pending": True},
        headers=env.headers,
    )
    assert exported.status_code == 200
    from io import BytesIO

    from openpyxl import load_workbook

    cells = [
        str(cell.value)
        for row in load_workbook(BytesIO(exported.content))["Özet"].iter_rows()
        for cell in row
    ]
    assert any("1 bulgu kaynağına bağlanamadığı" in cell for cell in cells)


def test_silinen_belgenin_bulgulari_okuma_yollarindan_duser(env: Env) -> None:
    document_id, job_id = env.upload()
    env.run(job_id)
    finding = env.get(f"tenders/{env.tender_id}/requirements")[0]["id"]
    env.client.delete(f"/api/v1/documents/{document_id}", headers=env.headers)

    for suffix in ("requirements", "deliverables", "risks", "timeline", "compliance"):
        assert env.get(f"tenders/{env.tender_id}/{suffix}") == [], suffix
    panel = env.get("panel")
    assert panel["deadlines"] == []
    assert panel["exposures"] == []
    patched = env.client.patch(
        f"/api/v1/requirements/{finding}", json={"action": "approve"}, headers=env.headers
    )
    assert patched.status_code == 404


def test_bos_belge_basarili_sayilmaz(env: Env, monkeypatch: pytest.MonkeyPatch) -> None:
    from tenderiq_core.parsing import ParsedDocument, ParseSource

    class EmptyParser:
        def parse(self, path: object) -> ParsedDocument:
            return ParsedDocument(elements=[], page_count=1, source=ParseSource.DIGITAL)

    _, job_id = env.upload()
    monkeypatch.setattr(worker_parsing, "_parser", EmptyParser())
    env.process(job_id)
    job = env.get(f"jobs/{job_id}")
    assert job["status"] == "failed"
    assert "metin çıkarılamadı" in job["error_message"]


# ── Süpürücüler ─────────────────────────────────────────────────────────────


def _age(env: Env, table: str, column: str, row_id: object, minutes: int) -> None:
    with worker_db.tenant_session(env.tenant_id) as session:
        session.execute(
            text(
                f"UPDATE {table} SET {column} = now() - make_interval(mins => :m) "  # noqa: S608
                "WHERE id = :id"
            ),
            {"m": minutes, "id": row_id},
        )


def test_sahipsiz_is_bir_kez_yeniden_kuyruklanir(env: Env, monkeypatch: pytest.MonkeyPatch) -> None:
    _, lost = env.upload("kayip.pdf")
    _, fresh = env.upload("taze.pdf")
    _age(env, "job", "updated_at", lost, 20)
    sent: list[str] = []
    monkeypatch.setattr(
        tasks.celery_app, "send_task", lambda name, kwargs, queue: sent.append(kwargs["job_id"])
    )
    tasks.requeue_stale_jobs()
    tasks.requeue_stale_jobs()
    assert sent.count(str(lost)) == 1
    assert str(fresh) not in sent


def test_supurucu_tamamlanmakta_olan_yuklemeyi_bozmaz(env: Env) -> None:
    created = env.create()
    document_id = created["document"]["id"]
    env.storage.objects[created["storage_key"]] = PDF_BYTES
    _age(env, "document", "created_at", document_id, 48 * 60)

    # Tamamlama isteği satırı kilitlemişken süpürücü koşar.
    with worker_db.tenant_session(env.tenant_id) as session:
        session.execute(
            text("SELECT id FROM document WHERE id = :id FOR UPDATE"), {"id": document_id}
        )
        with ThreadPoolExecutor(1) as pool:
            sweep = pool.submit(tasks.cleanup_stale_uploads)
            sweep.result(20)
        session.execute(
            text("UPDATE document SET status = 'UPLOADED' WHERE id = :id"), {"id": document_id}
        )
    documents = env.get(f"tenders/{env.tender_id}/documents")
    assert documents[0]["status"] == "uploaded"
    assert created["storage_key"] in env.storage.objects


def test_bir_kiracinin_hatasi_otekinin_donem_sonunu_geri_sarmaz(
    pipeline_client: Pipeline,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    broken, healthy = Env(pipeline_client), Env(pipeline_client)
    past = datetime.now(UTC) - timedelta(days=1)
    for item in (broken, healthy):
        item.get("usage")
        with worker_db.tenant_session(item.tenant_id) as session:
            session.execute(
                update(Subscription).values(
                    plan=PlanTier.PRO, cancel_at_period_end=True, current_period_end=past
                )
            )
    original = billing_service._locked_subscription

    async def _locked(session: Any, tenant_id: uuid.UUID) -> Any:
        if tenant_id == broken.tenant_id:
            raise RuntimeError("bozuk kiracı")
        return await original(session, tenant_id)

    monkeypatch.setattr(billing_service, "_locked_subscription", _locked)
    assert tasks.apply_due_subscription_changes() == 1
    plans = []
    for item in (broken, healthy):
        with worker_db.tenant_session(item.tenant_id) as session:
            plans.append(session.scalar(select(Subscription.plan)))
    assert plans == [PlanTier.PRO, PlanTier.FREE]


# ── Panel son tarihleri ─────────────────────────────────────────────────────


def test_panel_yaklasan_tarihi_gecmis_yigininin_arkasinda_birakmaz(
    env: Env, monkeypatch: pytest.MonkeyPatch
) -> None:
    document_id, job_id = env.upload()
    env.run(job_id)

    class FixedDateTime(datetime):
        """2026-12-31 22:30 UTC = İstanbul'da 1 Ocak 2027."""

        @classmethod
        def now(cls, tz: Any = None) -> datetime:
            return datetime(2026, 12, 31, 22, 30, tzinfo=UTC).astimezone(tz)

    monkeypatch.setattr(panel_module, "datetime", FixedDateTime)
    values = ["01.02.2020"] * 120 + ["31.12.2026", "01.01.2027", "15.01.2027"]
    with worker_db.tenant_session(env.tenant_id) as session:
        element = session.scalar(select(ParsedElement))
        assert element is not None
        for index, value in enumerate(values, start=100):
            session.add(
                TimelineEvent(
                    tenant_id=env.tenant_id,
                    tender_id=uuid.UUID(env.tender_id),
                    document_id=uuid.UUID(document_id),
                    seq=index,
                    label="Son teklif",
                    kind="bid_deadline",
                    value_text=value,
                    source_element_id=element.id,
                    grounding_resolution="element",
                    source_quote="alıntı",
                )
            )
    due = [item["due_date"] for item in env.get("panel?limit=4")["deadlines"]]
    assert due == ["2027-01-01", "2027-01-15", "2026-12-31", "2020-02-01"]
    assert date(2027, 1, 1).isoformat() == due[0]
