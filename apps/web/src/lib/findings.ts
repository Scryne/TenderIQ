import type { components, paths } from "@tenderiq/api-client";

import type { StatusTone } from "@/components/status-pill";

/** Üretilen istemciden bulgu yanıt tipleri (B.5 sözleşmesi — elle tip yazılmaz). */
type Ok<P extends keyof paths> = paths[P] extends {
  get: { responses: { 200: { content: { "application/json": infer T } } } };
}
  ? T
  : never;

export type RequirementFinding = Ok<"/api/v1/tenders/{tender_id}/requirements">[number];
export type DeliverableFinding = Ok<"/api/v1/tenders/{tender_id}/deliverables">[number];
export type RiskFinding = Ok<"/api/v1/tenders/{tender_id}/risks">[number];
export type TimelineFinding = Ok<"/api/v1/tenders/{tender_id}/timeline">[number];
export type ComplianceFinding = Ok<"/api/v1/tenders/{tender_id}/compliance">[number];
export type FindingSource = RequirementFinding["source"];

export type AnyFinding =
  | RequirementFinding
  | DeliverableFinding
  | RiskFinding
  | TimelineFinding
  | ComplianceFinding;

export type FindingCategory =
  | "requirements"
  | "deliverables"
  | "risks"
  | "timeline"
  | "compliance";

/**
 * Tekil: segment etiketinde yer kazandırır (beş seçenek + sayaç dar bölmeye sığar)
 * ve boş durumda "Gereksinim bulgusu çıkarılmadı" diye doğru okunur.
 */
export const CATEGORY_LABELS: Record<FindingCategory, string> = {
  requirements: "Gereksinim",
  deliverables: "Belge",
  risks: "Risk",
  timeline: "Takvim",
  compliance: "Uygunluk",
};

/** İnceleme uçlarının (yorum/geçmiş/bulk) kullandığı tekil bulgu türü anahtarı. */
export type FindingKind = components["schemas"]["FindingKind"];
export type ReviewStatus = components["schemas"]["ReviewStatus"];
export type ReviewAction = components["schemas"]["ReviewAction"];

export const CATEGORY_TO_KIND: Record<FindingCategory, FindingKind> = {
  requirements: "requirement",
  deliverables: "deliverable",
  risks: "risk",
  timeline: "timeline",
  compliance: "compliance",
};

/** İnceleme durumu rozetleri. */
export const REVIEW_STATUS: Record<ReviewStatus, { label: string; tone: StatusTone }> = {
  pending: { label: "Onay bekliyor", tone: "neutral" },
  approved: { label: "Onaylandı", tone: "success" },
  edited: { label: "Düzeltildi", tone: "info" },
  rejected: { label: "Reddedildi", tone: "danger" },
};

export const REQUIREMENT_KIND_LABELS: Record<string, string> = {
  technical: "Teknik",
  administrative: "İdari",
  financial: "Mali",
};

export const DELIVERABLE_KIND_LABELS: Record<string, string> = {
  document: "Belge",
  certificate: "Sertifika",
  guarantee: "Teminat",
  other: "Diğer",
};

export const RISK_SEVERITY: Record<string, { label: string; tone: StatusTone }> = {
  high: { label: "Yüksek", tone: "danger" },
  medium: { label: "Orta", tone: "warning" },
  low: { label: "Düşük", tone: "neutral" },
};

export const RISK_CATEGORY_LABELS: Record<string, string> = {
  penalty: "Cezai şart",
  termination: "Fesih",
  warranty: "Garanti",
  payment: "Ödeme",
  other: "Diğer",
};

export const TIMELINE_KIND_LABELS: Record<string, string> = {
  tender_date: "İhale tarihi",
  bid_deadline: "Son teklif",
  delivery: "Teslim/süre",
  warranty: "Garanti süresi",
  other: "Diğer",
};

export const COMPLIANCE_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  met: { label: "Karşılanıyor", tone: "success" },
  partial: { label: "Kısmen", tone: "warning" },
  unmet: { label: "Karşılanmıyor", tone: "danger" },
};

/** Kaynak konumu ve karar durumu dışında her türün ortak görünümü. */
export type FindingItem = {
  id: string;
  category: FindingCategory;
  finding: AnyFinding;
  title: string;
  status: ReviewStatus;
  /** Sınıflandırma: önem, uygunluk durumu ya da tür. */
  tag: { label: string; tone: StatusTone };
  mandatory: boolean;
  /** Eleme riski: yüksek risk ya da karşılanmayan gereksinim. */
  exposure: boolean;
};

export function toFindingItem(category: FindingCategory, finding: AnyFinding): FindingItem {
  const base = {
    id: finding.id,
    category,
    finding,
    // Bayat API kodu `review` alanını göndermezse sayfa çökmez, bulgu bekliyor görünür.
    status: (finding.review as AnyFinding["review"] | undefined)?.status ?? ("pending" as const),
    mandatory: "is_mandatory" in finding && finding.is_mandatory,
    exposure: false,
  };
  if ("severity" in finding) {
    const severity = RISK_SEVERITY[finding.severity];
    return {
      ...base,
      title: finding.text,
      tag: {
        label: severity === undefined ? finding.severity : `${severity.label} risk`,
        tone: severity?.tone ?? "neutral",
      },
      exposure: finding.severity === "high",
    };
  }
  if ("requirement_text" in finding) {
    const status = COMPLIANCE_STATUS[finding.status];
    return {
      ...base,
      title: finding.requirement_text,
      tag: { label: status?.label ?? finding.status, tone: status?.tone ?? "neutral" },
      exposure: finding.status === "unmet",
    };
  }
  if ("value_text" in finding) {
    return {
      ...base,
      title: `${finding.label}: ${finding.value_text}`,
      tag: { label: TIMELINE_KIND_LABELS[finding.kind] ?? finding.kind, tone: "neutral" },
    };
  }
  if ("name" in finding) {
    return {
      ...base,
      title: finding.name,
      tag: { label: DELIVERABLE_KIND_LABELS[finding.kind] ?? finding.kind, tone: "neutral" },
    };
  }
  return {
    ...base,
    title: finding.text,
    tag: { label: REQUIREMENT_KIND_LABELS[finding.kind] ?? finding.kind, tone: "neutral" },
  };
}

/** PDF vurgu katmanının çizeceği kutu; konumsuz formatlarda (DOCX/XLSX) null. */
export function sourceBbox(
  source: FindingSource,
): { x0: number; y0: number; x1: number; y1: number } | null {
  if (
    source.bbox_x0 == null ||
    source.bbox_y0 == null ||
    source.bbox_x1 == null ||
    source.bbox_y1 == null
  ) {
    return null;
  }
  return { x0: source.bbox_x0, y0: source.bbox_y0, x1: source.bbox_x1, y1: source.bbox_y1 };
}
