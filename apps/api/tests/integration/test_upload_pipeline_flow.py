"""Sprint 1.1–2.2 uçtan uca akış: doküman kaydı → tamamlama → işleme hattı → parse
verisi → chunk + embedding (pgvector) → extracting (hibrit getirim + LangGraph +
şema-zorlamalı ajanlar + zorunlu grounding + bulgu yazımı + API uçları).

Nesne depolama sahte (in-memory) servisle, kuyruklama stub ile, hibrit parser
sahte parser'la, embedding modeli sahte embedder'la, LLM sahte istemciyle
değiştirilir (Docling/BGE-M3/Claude gerektirmez); reranker kapalıdır (RRF
sırası). Worker pipeline'ı Celery broker'sız, senkron çağrılarak aynı test
DB'sinde koşar. pgvector yazımı ve semantik getirim sorgusu GERÇEKTİR
(vector(1024) kolon sözleşmesi dahil).
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Sequence
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text

import tenderiq_worker.db as worker_db
import tenderiq_worker.extraction as worker_extraction
import tenderiq_worker.indexing as worker_indexing
import tenderiq_worker.parsing as worker_parsing
from tenderiq_core.agents.schemas import (
    ComplianceCheck,
    DeliverableExtraction,
    RequirementExtraction,
    RiskExtraction,
    TimelineExtraction,
)
from tenderiq_core.findings import GroundingResolution
from tenderiq_core.models import (
    Chunk,
    ComplianceResult,
    Deliverable,
    Document,
    Embedding,
    Job,
    JobStatus,
    Requirement,
    RiskFlag,
    TimelineEvent,
)
from tenderiq_core.models import ParsedElement as ParsedElementRow
from tenderiq_core.parsing import (
    BoundingBox,
    ElementKind,
    ParsedDocument,
    ParsedElement,
    ParseSource,
)
from tenderiq_core.retrieval import HybridRetriever, load_corpus, semantic_search
from tenderiq_core.storage import ObjectInfo, verified_storage_key
from tenderiq_worker.tasks import documents as document_tasks
from tenderiq_worker.tasks.documents import _run_pipeline, cleanup_stale_uploads

pytestmark = pytest.mark.integration

PDF_BYTES = b"%PDF-1.7\n%TenderIQ test\n"

# Sahte parser çıktısı: 2 sayfa, sayfa+bbox'lı öğeler (izlenebilirlik sözleşmesi).
FAKE_PARSED = ParsedDocument(
    elements=[
        ParsedElement(
            text="1. KAPSAM",
            page=1,
            kind=ElementKind.HEADING,
            bbox=BoundingBox(x0=72.0, y0=90.0, x1=200.0, y1=110.0),
        ),
        ParsedElement(
            text="Yüklenici tüm maddeleri karşılamak zorundadır.",
            page=2,
            kind=ElementKind.PARAGRAPH,
            bbox=BoundingBox(x0=72.0, y0=120.0, x1=480.0, y1=150.0),
            section="1. KAPSAM",
        ),
    ],
    page_count=2,
    source=ParseSource.DIGITAL,
)


class FakeStorage:
    """StorageService arayüzünün in-memory eşleniği."""

    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}
        self.deleted: list[str] = []

    def presigned_put_url(self, key: str, *, content_type: str, expires_in: int = 3600) -> str:
        return f"https://fake-storage.local/{key}?put"

    def presigned_get_url(self, key: str, *, expires_in: int = 3600) -> str:
        return f"https://fake-storage.local/{key}?get"

    def head_object(self, key: str) -> ObjectInfo | None:
        data = self.objects.get(key)
        if data is None:
            return None
        return ObjectInfo(size_bytes=len(data), content_type="")

    def read_prefix(self, key: str, *, length: int) -> bytes:
        return self.objects[key][:length]

    def download_file(self, key: str, destination: Path) -> None:
        destination.write_bytes(self.objects[key])

    def copy_object(self, source_key: str, target_key: str) -> None:
        self.objects[target_key] = self.objects[source_key]

    def delete_object(self, key: str) -> None:
        self.objects.pop(key, None)
        self.deleted.append(key)


class FakeDocumentParser:
    """Hibrit parser'ın sabit sonuçlu eşleniği (parse fazının DB yazımını test eder)."""

    def __init__(self) -> None:
        self.paths: list[Path] = []

    def parse(self, path: Path) -> ParsedDocument:
        self.paths.append(path)
        return FAKE_PARSED


class FakeExtractionLLM:
    """StructuredLLM sözleşmesinin deterministik eşleniği (Sprint 2.2 + 2.3 ajanları).

    Requirements: biri gerçek alıntılı (grounding ELEMENT'e bağlanır), biri
    uydurma alıntılı (UNGROUNDED → API'den dönmemeli). Deliverables/Risks/Timeline:
    tek gerçek alıntılı öğe. Compliance (Sprint 2.3): tek grounded gereksinimi
    'met' değerlendirir (yalnız yetkinlik profili tanımlıysa çağrılır).
    """

    model_name = "fake-claude"

    def extract(self, *, system: str, prompt: str, schema: type) -> object:
        if schema is RequirementExtraction:
            return RequirementExtraction.model_validate(
                {
                    "items": [
                        {
                            "text": "Yüklenici tüm maddeleri karşılamalıdır.",
                            "kind": "administrative",
                            "is_mandatory": True,
                            "source_index": 1,
                            "source_quote": "Yüklenici tüm maddeleri karşılamak zorundadır.",
                        },
                        {
                            "text": "Sunucular %99,9 erişilebilirlik sağlamalıdır.",
                            "kind": "technical",
                            "is_mandatory": True,
                            "source_index": 1,
                            "source_quote": "yüzde 99,9 erişilebilirlik",  # kaynakta YOK
                        },
                    ]
                }
            )
        if schema is DeliverableExtraction:
            return DeliverableExtraction.model_validate(
                {
                    "items": [
                        {
                            "name": "Kapsam taahhütnamesi",
                            "kind": "document",
                            "is_mandatory": True,
                            "source_index": 1,
                            "source_quote": "tüm maddeleri karşılamak zorundadır",
                        }
                    ]
                }
            )
        if schema is RiskExtraction:
            return RiskExtraction.model_validate(
                {
                    "items": [
                        {
                            "text": "Tüm maddelerin karşılanması zorunluluğu ağır külfet doğurur.",
                            "severity": "medium",
                            "category": "other",
                            "source_index": 1,
                            "source_quote": "tüm maddeleri karşılamak zorundadır",
                        }
                    ]
                }
            )
        if schema is TimelineExtraction:
            return TimelineExtraction.model_validate(
                {
                    "items": [
                        {
                            "label": "Yükümlülük kapsamı",
                            "kind": "other",
                            "value_text": "sözleşme süresince",
                            "source_index": 1,
                            "source_quote": "Yüklenici tüm maddeleri karşılamak zorundadır.",
                        }
                    ]
                }
            )
        if schema is ComplianceCheck:
            return ComplianceCheck.model_validate(
                {
                    "items": [
                        {
                            "requirement_index": 1,
                            "status": "met",
                            "rationale": "Profil yükümlülükleri karşıladığını beyan ediyor.",
                        }
                    ]
                }
            )
        raise AssertionError(f"beklenmeyen şema: {schema}")


class FakeEmbedder:
    """EmbeddingModel sözleşmesinin deterministik eşleniği.

    dim=1024, DB'deki ``vector(1024)`` kolon sözleşmesini GERÇEK insert ile sınar
    (yanlış boyut pgvector tarafından reddedilirdi).
    """

    model_name = "fake-bge-m3"
    dim = 1024

    def __init__(self) -> None:
        self.inputs: list[str] = []

    def embed(self, texts: Sequence[str]) -> list[list[float]]:
        self.inputs.extend(texts)
        return [[float(index + 1)] + [0.0] * (self.dim - 1) for index in range(len(texts))]


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _register_and_login(client: TestClient, *, slug: str, email: str) -> tuple[str, str]:
    register = client.post(
        "/api/v1/auth/register",
        json={"org_name": slug, "org_slug": slug, "email": email, "password": "sifre-12345"},
    )
    assert register.status_code == 201, register.text
    login = client.post("/api/v1/auth/login", json={"email": email, "password": "sifre-12345"})
    assert login.status_code == 200
    return register.json()["user"]["tenant_id"], login.json()["access_token"]


@pytest.fixture
def pipeline_client(
    api_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> tuple[TestClient, FakeStorage, list[tuple]]:
    """api_client + sahte depolama/parser + kuyruklama kaydedici; worker fabrikası sıfırlanır."""
    fake_storage = FakeStorage()
    enqueued: list[tuple] = []
    api_client.app.state.storage = fake_storage  # type: ignore[attr-defined]
    api_client.app.state.enqueue_document_job = (  # type: ignore[attr-defined]
        lambda job_id, tenant_id: enqueued.append((job_id, tenant_id))
    )
    # Parse fazı sahte depolama + sahte parser kullanır (Docling/R2 gerektirmez);
    # indexing fazı sahte embedder kullanır (BGE-M3 indirmesi gerektirmez).
    monkeypatch.setattr(worker_parsing, "_storage", fake_storage)
    monkeypatch.setattr(worker_parsing, "_parser", FakeDocumentParser())
    monkeypatch.setattr(worker_indexing, "_embedder", FakeEmbedder())
    # Extracting fazı: reranker kapalı ((None,) = "yüklendi, kapalı") — cross-encoder
    # indirmesi gerektirmez; embedder'ı indexing ile paylaşır (yukarıdaki fake).
    # LLM sahte istemcidir (Sprint 2.2 ajanları gerçek Claude çağrısı yapmaz).
    monkeypatch.setattr(worker_extraction, "_reranker_cache", (None,))
    monkeypatch.setattr(worker_extraction, "_llm_cache", (FakeExtractionLLM(),))
    # Worker sync engine, bu fixture'ın DATABASE_URL'ini görsün diye sıfırlanır.
    worker_db._engine = None
    worker_db._factory = None
    return api_client, fake_storage, enqueued


def test_yukleme_tamamlama_ve_pipeline(
    pipeline_client: tuple[TestClient, FakeStorage, list[tuple]],
) -> None:
    client, storage, enqueued = pipeline_client
    tenant_id, token = _register_and_login(client, slug="org-flow", email="flow@org.com")

    tender = client.post("/api/v1/tenders", json={"title": "Akış İhalesi"}, headers=_auth(token))
    assert tender.status_code == 201
    tender_id = tender.json()["id"]

    # Allowlist: izinsiz içerik türü kayıt aşamasında reddedilir.
    bad_type = client.post(
        f"/api/v1/tenders/{tender_id}/documents",
        json={"filename": "zarar.html", "content_type": "text/html"},
        headers=_auth(token),
    )
    assert bad_type.status_code == 400
    assert bad_type.json()["error"]["code"] == "validation_error"

    # Idempotency-Key: aynı anahtar ikinci kez yeni kayıt açmaz.
    headers = {**_auth(token), "Idempotency-Key": "yukleme-1"}
    first = client.post(
        f"/api/v1/tenders/{tender_id}/documents",
        json={"filename": "şartname.pdf", "content_type": "application/pdf"},
        headers=headers,
    )
    assert first.status_code == 201, first.text
    document = first.json()["document"]
    storage_key = first.json()["storage_key"]
    replay = client.post(
        f"/api/v1/tenders/{tender_id}/documents",
        json={"filename": "şartname.pdf", "content_type": "application/pdf"},
        headers=headers,
    )
    assert replay.json()["document"]["id"] == document["id"]

    # Nesne henüz yüklenmemişken tamamlama → 409.
    too_early = client.post(f"/api/v1/documents/{document['id']}/complete", headers=_auth(token))
    assert too_early.status_code == 409

    # "Yükleme" yapılır ve tamamlama doğrulamadan geçer.
    storage.objects[storage_key] = PDF_BYTES
    complete = client.post(f"/api/v1/documents/{document['id']}/complete", headers=_auth(token))
    assert complete.status_code == 200, complete.text
    body = complete.json()
    assert body["document"]["status"] == "uploaded"
    assert body["document"]["size_bytes"] == len(PDF_BYTES)
    job_id = body["job"]["id"]
    assert body["job"]["status"] == "queued"
    assert enqueued == [(uuid.UUID(job_id), uuid.UUID(tenant_id))]

    # Tamamlama idempotent: ikinci çağrı aynı işi döndürür, YENİ iş yaratmaz.
    # Hâlâ queued olan iş yeniden yayınlanır (ilk yayın broker kesintisinde
    # kaybolmuş olabilir; task idempotent olduğundan mükerrer teslim güvenlidir).
    again = client.post(f"/api/v1/documents/{document['id']}/complete", headers=_auth(token))
    assert again.status_code == 200
    assert again.json()["job"]["id"] == job_id
    assert enqueued == [(uuid.UUID(job_id), uuid.UUID(tenant_id))] * 2

    # İş durumu sorgulanır.
    job = client.get(f"/api/v1/jobs/{job_id}", headers=_auth(token))
    assert job.status_code == 200
    assert job.json()["status"] == "queued"

    # Worker pipeline'ı senkron koşulur (Celery broker'sız).
    result = _run_pipeline(uuid.UUID(job_id), uuid.UUID(tenant_id))
    assert result == "review_ready"
    # İkinci koşum idempotent no-op'tur.
    assert _run_pipeline(uuid.UUID(job_id), uuid.UUID(tenant_id)) == "already_terminal"

    job_after = client.get(f"/api/v1/jobs/{job_id}", headers=_auth(token)).json()
    assert job_after["status"] == "review_ready"
    assert job_after["attempts"] == 1
    assert job_after["finished_at"] is not None

    # İş nihai duruma ulaştıktan sonra complete artık yeniden yayınlamaz.
    terminal = client.post(f"/api/v1/documents/{document['id']}/complete", headers=_auth(token))
    assert terminal.status_code == 200
    assert terminal.json()["job"]["status"] == "review_ready"
    assert len(enqueued) == 2
    tender_after = client.get(f"/api/v1/tenders/{tender_id}", headers=_auth(token)).json()
    assert tender_after["status"] == "review_ready"

    # Parse fazı izlenebilirlik verisini yazdı: her öğe sayfa + bbox + kaynak taşır.
    document_uuid = uuid.UUID(document["id"])
    tenant_uuid = uuid.UUID(tenant_id)
    with worker_db.tenant_session(tenant_uuid) as session:
        rows = list(
            session.scalars(
                select(ParsedElementRow)
                .where(ParsedElementRow.document_id == document_uuid)
                .order_by(ParsedElementRow.seq)
            )
        )
        assert [(row.seq, row.page) for row in rows] == [(0, 1), (1, 2)]
        assert rows[0].kind is ElementKind.HEADING
        assert rows[0].source is ParseSource.DIGITAL
        assert rows[0].bbox_x0 is not None
        assert rows[1].section == "1. KAPSAM"
        doc_row = session.get(Document, document_uuid)
        assert doc_row is not None
        assert doc_row.page_count == 2

        # Indexing fazı yapı-farkında chunk'ı + pgvector embedding'ini yazdı:
        # başlık + paragraf tek chunk'ta, bölüm/sayfa/öğe aralığı izlenebilir.
        chunk_rows = list(
            session.scalars(
                select(Chunk).where(Chunk.document_id == document_uuid).order_by(Chunk.seq)
            )
        )
        assert len(chunk_rows) == 1
        chunk_row = chunk_rows[0]
        assert chunk_row.text == "1. KAPSAM\nYüklenici tüm maddeleri karşılamak zorundadır."
        assert chunk_row.section == "1. KAPSAM"
        assert (chunk_row.page_start, chunk_row.page_end) == (1, 2)
        assert (chunk_row.element_seq_start, chunk_row.element_seq_end) == (0, 1)
        embedding_rows = list(
            session.scalars(select(Embedding).where(Embedding.chunk_id == chunk_row.id))
        )
        assert len(embedding_rows) == 1
        assert embedding_rows[0].model == "fake-bge-m3"
        assert len(list(embedding_rows[0].vector)) == 1024  # vector(1024) gidiş-dönüş

    # Parse fazı idempotent: yeniden koşum öğeleri çoğaltmaz (delete+insert).
    worker_parsing.run_parsing_phase(uuid.UUID(job_id), tenant_uuid)
    with worker_db.tenant_session(tenant_uuid) as session:
        count = len(
            list(
                session.scalars(
                    select(ParsedElementRow.id).where(ParsedElementRow.document_id == document_uuid)
                )
            )
        )
        assert count == 2

    # Indexing fazı idempotent: yeniden koşum chunk/embedding çoğaltmaz
    # (delete+insert; embedding'ler FK cascade ile birlikte yenilenir).
    worker_indexing.run_indexing_phase(uuid.UUID(job_id), tenant_uuid)
    with worker_db.tenant_session(tenant_uuid) as session:
        chunk_ids = list(
            session.scalars(select(Chunk.id).where(Chunk.document_id == document_uuid))
        )
        assert len(chunk_ids) == 1
        embedding_count = len(
            list(session.scalars(select(Embedding.id).where(Embedding.chunk_id.in_(chunk_ids))))
        )
        assert embedding_count == 1

    # Hibrit getirim gerçek pgvector üzerinde (Sprint 2.1): TR sorgu hem semantik
    # hem BM25 yolundan chunk'ı bulur; citation zinciri (sayfa+öğe aralığı) taşınır.
    with worker_db.tenant_session(tenant_uuid) as session:
        corpus = load_corpus(session, [document_uuid])
    assert len(corpus) == 1
    shared_embedder = worker_indexing.get_embedder()

    def _semantic(query_vector: Sequence[float], top_k: int) -> list[tuple[uuid.UUID, float]]:
        with worker_db.tenant_session(tenant_uuid) as session:
            return semantic_search(
                session,
                query_vector=query_vector,
                document_ids=[document_uuid],
                model=shared_embedder.model_name,
                top_k=top_k,
            )

    retriever = HybridRetriever(corpus=corpus, embedder=shared_embedder, semantic_search=_semantic)
    hits = retriever.retrieve("yüklenici zorunlu maddeler")
    assert hits, "hibrit getirim sonuç dönmedi"
    assert hits[0].entry.chunk_id == corpus.entries[0].chunk_id
    assert hits[0].semantic_rank == 1  # pgvector cosine yolu
    assert hits[0].keyword_rank == 1  # BM25 yolu ("yüklenici")
    assert (hits[0].entry.page_start, hits[0].entry.page_end) == (1, 2)
    assert (hits[0].entry.element_seq_start, hits[0].entry.element_seq_end) == (0, 1)

    # Sprint 2.2 bulguları ilk pipeline koşumunda yazıldı; ancak yukarıdaki
    # idempotent yeniden-parse öğeleri delete+insert ettiğinden kaynağa bağlı
    # bulgular FK cascade ile silindi (bilinçli davranış: bayat kaynağa işaret
    # eden bulgu kalamaz). FK'sız UNGROUNDED satır yerinde kalır.
    with worker_db.tenant_session(tenant_uuid) as session:
        leftover = list(
            session.scalars(select(Requirement).where(Requirement.document_id == document_uuid))
        )
        assert [r.grounding_resolution for r in leftover] == [GroundingResolution.UNGROUNDED]

    # Fazın yeniden koşumu bulguları YENİ öğelere bağlayarak yeniden üretir;
    # ikinci koşum idempotenttir (delete+insert — çoğaltmaz).
    worker_extraction.run_extraction_phase(uuid.UUID(job_id), tenant_uuid)
    worker_extraction.run_extraction_phase(uuid.UUID(job_id), tenant_uuid)
    with worker_db.tenant_session(tenant_uuid) as session:
        req_rows = list(
            session.scalars(
                select(Requirement)
                .where(Requirement.document_id == document_uuid)
                .order_by(Requirement.seq)
            )
        )
        assert len(req_rows) == 2
        grounded_req = next(r for r in req_rows if r.source_element_id is not None)
        ungrounded_req = next(r for r in req_rows if r.source_element_id is None)
        assert grounded_req.grounding_resolution is GroundingResolution.ELEMENT
        assert grounded_req.tender_id == uuid.UUID(tender_id)
        source_element = session.get(ParsedElementRow, grounded_req.source_element_id)
        assert source_element is not None
        assert source_element.seq == 1  # "Yüklenici tüm maddeleri..." paragrafı
        assert ungrounded_req.grounding_resolution is GroundingResolution.UNGROUNDED
        del_rows = list(
            session.scalars(select(Deliverable).where(Deliverable.document_id == document_uuid))
        )
        assert len(del_rows) == 1
        assert del_rows[0].source_element_id is not None
        # Sprint 2.3: risk + takvim bulguları da grounded yazıldı (aynı idempotent desen).
        risk_rows = list(
            session.scalars(select(RiskFlag).where(RiskFlag.document_id == document_uuid))
        )
        assert len(risk_rows) == 1
        assert risk_rows[0].source_element_id is not None
        assert risk_rows[0].severity.value == "medium"
        timeline_rows = list(
            session.scalars(select(TimelineEvent).where(TimelineEvent.document_id == document_uuid))
        )
        assert len(timeline_rows) == 1
        assert timeline_rows[0].source_element_id is not None

    # API uçları: yalnız kaynağa bağlı bulgular döner (ADR-0006 — grounding
    # zorunluluğu kanıtı: UNGROUNDED gereksinim yanıtta YOK).
    requirements = client.get(f"/api/v1/tenders/{tender_id}/requirements", headers=_auth(token))
    assert requirements.status_code == 200, requirements.text
    req_body = requirements.json()
    assert len(req_body) == 1
    assert req_body[0]["text"] == "Yüklenici tüm maddeleri karşılamalıdır."
    assert req_body[0]["kind"] == "administrative"
    assert req_body[0]["is_mandatory"] is True
    req_source = req_body[0]["source"]
    assert req_source["page"] == 2
    assert req_source["element_seq"] == 1
    assert req_source["section"] == "1. KAPSAM"
    assert req_source["bbox_x0"] is not None  # Faz 3 PDF vurgusu için konum hazır
    assert req_source["quote"] == "Yüklenici tüm maddeleri karşılamak zorundadır."
    assert req_source["resolution"] == "element"

    deliverables = client.get(f"/api/v1/tenders/{tender_id}/deliverables", headers=_auth(token))
    assert deliverables.status_code == 200
    del_body = deliverables.json()
    assert len(del_body) == 1
    assert del_body[0]["name"] == "Kapsam taahhütnamesi"
    assert del_body[0]["kind"] == "document"
    assert del_body[0]["source"]["element_seq"] == 1

    risks = client.get(f"/api/v1/tenders/{tender_id}/risks", headers=_auth(token))
    assert risks.status_code == 200
    risk_body = risks.json()
    assert len(risk_body) == 1
    assert risk_body[0]["severity"] == "medium"
    assert risk_body[0]["category"] == "other"
    assert risk_body[0]["source"]["element_seq"] == 1

    timeline = client.get(f"/api/v1/tenders/{tender_id}/timeline", headers=_auth(token))
    assert timeline.status_code == 200
    tl_body = timeline.json()
    assert len(tl_body) == 1
    assert tl_body[0]["kind"] == "other"
    assert tl_body[0]["value_text"] == "sözleşme süresince"
    assert tl_body[0]["source"]["element_seq"] == 1

    # Compliance (Sprint 2.3): yetkinlik profili tanımlanmadan gap analizi üretilmez.
    empty_compliance = client.get(f"/api/v1/tenders/{tender_id}/compliance", headers=_auth(token))
    assert empty_compliance.status_code == 200
    assert empty_compliance.json() == []

    # Profil tanımlanır (upsert), çıkarım yeniden koşar → gap analizi üretilir.
    profile_content = "Firmamız tüm sözleşme yükümlülüklerini karşılayacak kapasitededir."
    upsert = client.post(
        "/api/v1/capability-profile", json={"content": profile_content}, headers=_auth(token)
    )
    assert upsert.status_code == 200, upsert.text
    assert upsert.json()["content"] == profile_content
    got_profile = client.get("/api/v1/capability-profile", headers=_auth(token))
    assert got_profile.status_code == 200
    assert got_profile.json()["content"] == profile_content

    # ON CONFLICT DO UPDATE dalı: ikinci upsert YENİ satır açmaz, içeriği günceller
    # (kiracı-tekil profil; eşzamanlı-create yarışına karşı atomik). Aynı id döner.
    updated_content = profile_content + " ISO 9001 ve TSE belgelerimiz mevcuttur."
    reupsert = client.post(
        "/api/v1/capability-profile", json={"content": updated_content}, headers=_auth(token)
    )
    assert reupsert.status_code == 200, reupsert.text
    assert reupsert.json()["content"] == updated_content
    assert reupsert.json()["id"] == upsert.json()["id"]

    worker_extraction.run_extraction_phase(uuid.UUID(job_id), tenant_uuid)
    compliance = client.get(f"/api/v1/tenders/{tender_id}/compliance", headers=_auth(token))
    assert compliance.status_code == 200, compliance.text
    comp_body = compliance.json()
    assert len(comp_body) == 1  # yalnız grounded gereksinim değerlendirildi
    assert comp_body[0]["status"] == "met"
    assert comp_body[0]["requirement_text"] == "Yüklenici tüm maddeleri karşılamalıdır."
    assert comp_body[0]["source"]["element_seq"] == 1  # grounding gereksinimden devralındı

    # SSE: ilk status event'i anlık görüntüyü taşır. Akış, max_ticks ile sunucu
    # tarafından kapatılır; test istemci iptaline (TestClient'ta güvenilmez) dayanmaz.
    with client.stream(
        "GET", f"/api/v1/tenders/{tender_id}/stream?max_ticks=2", headers=_auth(token)
    ) as stream:
        assert stream.status_code == 200
        assert stream.headers["content-type"].startswith("text/event-stream")
        event_lines = [line for line in stream.iter_lines() if line]
        assert "event: status" in event_lines
        payload = json.loads(next(x for x in event_lines if x.startswith("data:"))[len("data:") :])
        assert payload["tender"]["status"] == "review_ready"
        assert payload["documents"][0]["job"]["status"] == "review_ready"

    # Kiracılar arası sızıntı: B, A'nın işini göremez (RLS → 404); A'nın
    # chunk/embedding satırları da B'nin bağlamında görünmez (getirim izolasyonu).
    tenant_b, token_b = _register_and_login(client, slug="org-flow-b", email="b@flowb.com")
    cross = client.get(f"/api/v1/jobs/{job_id}", headers=_auth(token_b))
    assert cross.status_code == 404
    # Bulgu uçları da kiracı-izoledir: B, A'nın ihalesini göremez (RLS → 404).
    for suffix in ("requirements", "deliverables", "risks", "timeline", "compliance"):
        assert (
            client.get(f"/api/v1/tenders/{tender_id}/{suffix}", headers=_auth(token_b)).status_code
            == 404
        )
    # B'nin kendi yetkinlik profili yoktur (A'nınki sızmaz).
    assert client.get("/api/v1/capability-profile", headers=_auth(token_b)).status_code == 404
    with worker_db.tenant_session(uuid.UUID(tenant_b)) as session:
        assert list(session.scalars(select(Chunk.id))) == []
        assert list(session.scalars(select(Embedding.id))) == []
        assert list(session.scalars(select(Requirement.id))) == []
        assert list(session.scalars(select(Deliverable.id))) == []
        assert list(session.scalars(select(RiskFlag.id))) == []
        assert list(session.scalars(select(TimelineEvent.id))) == []
        assert list(session.scalars(select(ComplianceResult.id))) == []


def test_magic_bytes_sahteciligi_reddedilir(
    pipeline_client: tuple[TestClient, FakeStorage, list[tuple]],
) -> None:
    client, storage, enqueued = pipeline_client
    _tenant_id, token = _register_and_login(client, slug="org-magic", email="magic@org.com")
    tender_id = client.post(
        "/api/v1/tenders", json={"title": "Magic"}, headers=_auth(token)
    ).json()["id"]

    created = client.post(
        f"/api/v1/tenders/{tender_id}/documents",
        json={"filename": "sahte.pdf", "content_type": "application/pdf"},
        headers=_auth(token),
    ).json()
    storage_key = created["storage_key"]
    document_id = created["document"]["id"]

    # PDF beyan edilmiş ama içerik ZIP → reddedilir, nesne silinir, doküman failed.
    storage.objects[storage_key] = b"PK\x03\x04zip-icerik"
    rejected = client.post(f"/api/v1/documents/{document_id}/complete", headers=_auth(token))
    assert rejected.status_code == 400
    assert rejected.json()["error"]["code"] == "validation_error"
    assert storage_key in storage.deleted
    assert enqueued == []

    docs = client.get(f"/api/v1/tenders/{tender_id}/documents", headers=_auth(token)).json()
    assert docs[0]["status"] == "failed"

    # failed durumdan tekrar tamamlama denenirse 409.
    conflict = client.post(f"/api/v1/documents/{document_id}/complete", headers=_auth(token))
    assert conflict.status_code == 409


def test_pipeline_ara_durumdan_devam_eder(
    pipeline_client: tuple[TestClient, FakeStorage, list[tuple]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, storage, _enqueued = pipeline_client
    tenant_id, token = _register_and_login(client, slug="org-resume", email="resume@org.com")
    tender_id = client.post(
        "/api/v1/tenders", json={"title": "Devam"}, headers=_auth(token)
    ).json()["id"]
    created = client.post(
        f"/api/v1/tenders/{tender_id}/documents",
        json={"filename": "devam.pdf", "content_type": "application/pdf"},
        headers=_auth(token),
    ).json()
    storage.objects[created["storage_key"]] = PDF_BYTES
    job_id = client.post(
        f"/api/v1/documents/{created['document']['id']}/complete", headers=_auth(token)
    ).json()["job"]["id"]

    # Parsing fazı ilk koşumda patlar → iş ara durumda (parsing) kalır.
    def _patlayan_faz(job: uuid.UUID, tenant: uuid.UUID) -> None:
        raise RuntimeError("parse patladı")

    monkeypatch.setitem(
        document_tasks._PHASE_HANDLERS, document_tasks.JobStatus.PARSING, _patlayan_faz
    )
    with pytest.raises(RuntimeError, match="parse patladı"):
        _run_pipeline(uuid.UUID(job_id), uuid.UUID(tenant_id))

    mid = client.get(f"/api/v1/jobs/{job_id}", headers=_auth(token)).json()
    assert mid["status"] == "parsing"
    assert mid["attempts"] == 1

    # Faz düzelir (gerçek parse handler'ı geri konur — indexing fazı parse
    # verisine ihtiyaç duyar); ikinci koşum baştan değil, kaldığı fazdan devam eder.
    monkeypatch.setitem(
        document_tasks._PHASE_HANDLERS,
        document_tasks.JobStatus.PARSING,
        document_tasks._parse_document,
    )
    assert _run_pipeline(uuid.UUID(job_id), uuid.UUID(tenant_id)) == "review_ready"
    final = client.get(f"/api/v1/jobs/{job_id}", headers=_auth(token)).json()
    assert final["attempts"] == 2


def test_failed_is_yeniden_kuyruklanir(
    pipeline_client: tuple[TestClient, FakeStorage, list[tuple]],
) -> None:
    """failed → queued yeniden kuyruklama ucu: durum sıfırlanır, iş yeniden yayınlanır."""
    client, storage, enqueued = pipeline_client
    tenant_id, token = _register_and_login(client, slug="org-retry", email="retry@org.com")
    tender_id = client.post(
        "/api/v1/tenders", json={"title": "Retry"}, headers=_auth(token)
    ).json()["id"]
    created = client.post(
        f"/api/v1/tenders/{tender_id}/documents",
        json={"filename": "retry.pdf", "content_type": "application/pdf"},
        headers=_auth(token),
    ).json()
    storage.objects[created["storage_key"]] = PDF_BYTES
    job_id = client.post(
        f"/api/v1/documents/{created['document']['id']}/complete", headers=_auth(token)
    ).json()["job"]["id"]
    assert len(enqueued) == 1

    # queued (failed olmayan) işte retry reddedilir.
    premature = client.post(f"/api/v1/jobs/{job_id}/retry", headers=_auth(token))
    assert premature.status_code == 409

    # İşi kalıcı hataya düşmüş gibi işaretle (deneme tükenmiş worker senaryosu).
    with worker_db.tenant_session(uuid.UUID(tenant_id)) as session:
        job = session.get(Job, uuid.UUID(job_id))
        assert job is not None
        job.transition_to(JobStatus.FAILED)
        job.error_message = "RuntimeError: parse patladı"

    retried = client.post(f"/api/v1/jobs/{job_id}/retry", headers=_auth(token))
    assert retried.status_code == 200, retried.text
    body = retried.json()
    assert body["status"] == "queued"
    assert body["error_message"] is None
    assert enqueued[-1] == (uuid.UUID(job_id), uuid.UUID(tenant_id))
    assert len(enqueued) == 2

    # Yeniden kuyruklanan iş hattı uçtan uca tamamlayabilir.
    assert _run_pipeline(uuid.UUID(job_id), uuid.UUID(tenant_id)) == "review_ready"

    # Kiracılar arası sızıntı: B, A'nın işini yeniden kuyruklayamaz (RLS → 404).
    _tenant_b, token_b = _register_and_login(client, slug="org-retry-b", email="b@retryb.com")
    cross = client.post(f"/api/v1/jobs/{job_id}/retry", headers=_auth(token_b))
    assert cross.status_code == 404


def test_yarim_yuklemeler_supurulur(
    pipeline_client: tuple[TestClient, FakeStorage, list[tuple]],
) -> None:
    client, storage, _enqueued = pipeline_client
    tenant_id, token = _register_and_login(client, slug="org-stale", email="stale@org.com")
    tender_id = client.post(
        "/api/v1/tenders", json={"title": "Süpürge"}, headers=_auth(token)
    ).json()["id"]
    created = client.post(
        f"/api/v1/tenders/{tender_id}/documents",
        json={"filename": "unutulan.pdf", "content_type": "application/pdf"},
        headers=_auth(token),
    ).json()
    document_id = created["document"]["id"]
    # Dosya depoya kondu ama complete hiç çağrılmadı (yarım yükleme senaryosu).
    storage.objects[created["storage_key"]] = PDF_BYTES

    # Kaydı 48 saat önceye çek (pending_upload TTL'i 24 saat).
    with worker_db.tenant_session(uuid.UUID(tenant_id)) as session:
        session.execute(
            text("UPDATE document SET created_at = now() - interval '48 hours' WHERE id = :id"),
            {"id": document_id},
        )

    assert cleanup_stale_uploads() >= 1
    docs = client.get(f"/api/v1/tenders/{tender_id}/documents", headers=_auth(token)).json()
    assert docs[0]["status"] == "failed"
    # Depodaki yetim nesne de temizlendi.
    assert created["storage_key"] in storage.deleted


def test_dokuman_onizleme_imzali_url(
    pipeline_client: tuple[TestClient, FakeStorage, list[tuple]],
) -> None:
    """Sprint 3.1: ``GET /documents/{id}/file`` imzalı önizleme URL'i döndürür.

    Yükleme tamamlanmadan 409; tamamlandıktan sonra imzalı GET URL'i;
    başka kiracıdan erişim RLS ile 404.
    """
    client, storage, _enqueued = pipeline_client
    _tenant_id, token = _register_and_login(client, slug="org-preview", email="preview@org.com")

    tender_id = client.post(
        "/api/v1/tenders", json={"title": "Önizleme İhalesi"}, headers=_auth(token)
    ).json()["id"]
    created = client.post(
        f"/api/v1/tenders/{tender_id}/documents",
        json={"filename": "şartname.pdf", "content_type": "application/pdf"},
        headers=_auth(token),
    ).json()
    document_id = created["document"]["id"]

    # Yükleme tamamlanmadan önizleme yok → 409.
    early = client.get(f"/api/v1/documents/{document_id}/file", headers=_auth(token))
    assert early.status_code == 409

    storage.objects[created["storage_key"]] = PDF_BYTES
    complete = client.post(f"/api/v1/documents/{document_id}/complete", headers=_auth(token))
    assert complete.status_code == 200

    file_response = client.get(f"/api/v1/documents/{document_id}/file", headers=_auth(token))
    assert file_response.status_code == 200
    body = file_response.json()
    # Önizleme, istemcinin yazabildiği yükleme anahtarını DEĞİL doğrulanmış kopyayı verir.
    assert verified_storage_key(created["storage_key"]) in body["url"]
    assert created["storage_key"] not in storage.objects
    assert body["url"].endswith("?get")
    assert body["content_type"] == "application/pdf"
    assert body["filename"] == "şartname.pdf"

    # RLS: başka kiracı aynı dokümanı göremez → 404.
    _other, other_token = _register_and_login(
        client, slug="org-preview-b", email="preview-b@org.com"
    )
    cross = client.get(f"/api/v1/documents/{document_id}/file", headers=_auth(other_token))
    assert cross.status_code == 404
