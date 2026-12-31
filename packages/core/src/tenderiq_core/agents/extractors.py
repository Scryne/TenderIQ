"""Çıkarım ajanı koşucuları (Sprint 2.2): şema-zorlamalı LLM + zorunlu grounding.

``ExtractionRunner`` graph'ın ``AgentRunner`` protokolünü uygular ve üç adımı
birleştirir: (1) numaralı bağlam bloklarından istem kur, (2) LLM'den şemaya
birebir uyan çıktı al (reddet-ve-yeniden-iste ``tenderiq_core.llm``'de),
(3) her öğeyi ``agents.grounding`` ile kaynağına bağla. UNGROUNDED öğeler
bulgu olarak DÖNER (worker düşük güvenle yazar; API göstermez) — hata kanalına
yazılmaz çünkü tek öğenin bağlanamaması faz hatası değildir (ADR-0006).

Geçici LLM hataları (rate limit, 5xx) istisna olarak yükselir → graph'ın
``RetryPolicy``si düğümü yeniden dener (ADR-0005 çifte katman).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence

from tenderiq_core.agents.context import AgentName
from tenderiq_core.agents.grounding import (
    ElementView,
    GroundedSource,
    GroundingResolution,
    ground_item,
)
from tenderiq_core.agents.numbers import unsupported_numbers
from tenderiq_core.agents.prompts import (
    AGENT_INSTRUCTIONS,
    PROMPT_VERSION,
    SYSTEM_PROMPT,
    build_context_block,
)
from tenderiq_core.agents.schemas import (
    DeliverableExtraction,
    ExtractedItem,
    ExtractionResult,
    RequirementExtraction,
    RiskExtraction,
    TimelineExtraction,
)
from tenderiq_core.agents.state import AgentFinding, ContextChunk
from tenderiq_core.llm import StructuredLLM
from tenderiq_core.logging import get_logger

logger = get_logger("tenderiq.agents.extractors")

# Kullanıcının karar verdiği değeri taşıyan alanlar: içlerindeki sayılar kaynakta
# geçmelidir (``agents.numbers``).
_VALUE_FIELDS = ("text", "name", "value_text")


class ExtractionRunner:
    """Tek ajanın koşucusu: bağlam → şemalı LLM çıktısı → grounding'li bulgular."""

    def __init__(
        self,
        *,
        name: AgentName,
        schema: type[ExtractionResult],
        llm: StructuredLLM,
        elements_by_seq: Mapping[int, ElementView],
    ) -> None:
        self._name = name
        self._schema = schema
        self._llm = llm
        self._elements_by_seq = elements_by_seq

    @property
    def name(self) -> AgentName:
        return self._name

    def run(self, context: Sequence[ContextChunk]) -> list[AgentFinding]:
        if not context:
            # Bağlam yoksa çıkaracak şey de yok; boş sonuç geçerlidir (retrieve
            # düğümü topyekûn boşluğu zaten hata kanalına yazar).
            return []
        result = self._llm.extract(
            system=SYSTEM_PROMPT,
            prompt=self._build_prompt(context),
            schema=self._schema,
        )
        findings: list[AgentFinding] = []
        for item in result.items:
            source = ground_item(
                source_index=item.source_index,
                quote=item.source_quote,
                contexts=context,
                elements_by_seq=self._elements_by_seq,
            )
            if source.is_grounded:
                source = self._reject_unsupported_numbers(item, source, context)
            findings.append(
                AgentFinding(
                    agent=self._name.value,
                    payload=item.model_dump(mode="json"),
                    chunk_id=source.chunk_id,
                    source=source,
                )
            )
        grounded = sum(1 for f in findings if f.source is not None and f.source.is_grounded)
        logger.info(
            "ajan_cikarimi_tamam",
            agent=self._name.value,
            model=self._llm.model_name,
            item_count=len(findings),
            grounded_count=grounded,
            ungrounded_count=len(findings) - grounded,
        )
        return findings

    def _reject_unsupported_numbers(
        self, item: ExtractedItem, source: GroundedSource, contexts: Sequence[ContextChunk]
    ) -> GroundedSource:
        """Kaynağında geçmeyen bir sayı taşıyan bulguyu kaynaksız sayar."""
        chunk = contexts[item.source_index - 1]
        evidence = f"{chunk.section or ''}\n{chunk.text}"
        for field in _VALUE_FIELDS:
            # Yalnız açıklama metni başka maddeye değinebilir; ad ve takvim değeri değil.
            missing = unsupported_numbers(
                str(getattr(item, field, "")),
                evidence,
                quote=item.source_quote,
                elsewhere="\n".join(c.text for c in contexts) if field == "text" else "",
            )
            if missing:
                logger.warning(
                    "bulgu_sayisi_kaynakta_yok",
                    agent=self._name.value,
                    field=field,
                    count=len(missing),
                )
                return GroundedSource(
                    resolution=GroundingResolution.UNGROUNDED, quote=item.source_quote
                )
        return source

    def _build_prompt(self, context: Sequence[ContextChunk]) -> str:
        parts = [AGENT_INSTRUCTIONS[self._name], "", "Bağlam blokları:"]
        for index, chunk in enumerate(context, start=1):
            parts.append("")
            parts.append(
                build_context_block(
                    index,
                    section=chunk.section,
                    page_start=chunk.page_start,
                    page_end=chunk.page_end,
                )
            )
            parts.append(chunk.text)
        return "\n".join(parts)


def create_extractor_runners(
    *, llm: StructuredLLM, elements_by_seq: Mapping[int, ElementView]
) -> tuple[ExtractionRunner, ...]:
    """Bağlam-çıkarım ajanlarının kümesini kurar (Sprint 2.2 + 2.3).

    Requirements/Deliverables (2.2) + Risks/Timeline (2.3) aynı çıkarım+grounding
    kalıbını paylaşır. Compliance Checker bu kümede DEĞİLdir: bağlamdan çıkarım
    değil, çıkarılmış gereksinimleri yetkinlik profiline karşı değerlendirmedir
    (``agents.compliance``; grafik sonrası worker adımı).
    """
    logger.info("cikarim_ajanlari_kuruldu", prompt_version=PROMPT_VERSION, model=llm.model_name)
    schemas: dict[AgentName, type[ExtractionResult]] = {
        AgentName.REQUIREMENTS: RequirementExtraction,
        AgentName.DELIVERABLES: DeliverableExtraction,
        AgentName.RISKS: RiskExtraction,
        AgentName.TIMELINE: TimelineExtraction,
    }
    return tuple(
        ExtractionRunner(name=name, schema=schema, llm=llm, elements_by_seq=elements_by_seq)
        for name, schema in schemas.items()
    )
