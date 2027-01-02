import type { PanelData } from "@/components/panel/panel-view";
import type { TenderRow } from "@/components/tenders/tender-list-view";
import { toFindingItem, type FindingItem, type ReviewStatus } from "@/lib/findings";

/* Uydurma veri: gerçek kurum, firma ya da şartname içermez. */

const ID = (no: number) => `8f2c1a94-0000-4000-8000-00000000000${no}`;

export const ORNEK_IHALELER: TenderRow[] = [
  {
    id: ID(1),
    title: "2026/128764 Bilgi işlem altyapı yenileme ve bakım hizmeti alımı",
    status: "review_ready",
    overview: {
      id: ID(1),
      created_at: "2026-07-02T09:00:00Z",
      document_count: 2,
      page_count: 164,
      finding_count: 46,
      decided_count: 18,
      exposure_count: 4,
      deadline: { label: "Son teklif", value_text: "18.08.2026 10:30", due_date: "2026-08-18" },
    },
  },
  {
    id: ID(2),
    title: "2026/119023 Kurum içi yazılım geliştirme hizmet alımı",
    status: "analyzing",
    overview: {
      id: ID(2),
      created_at: "2026-07-05T09:00:00Z",
      document_count: 1,
      page_count: 88,
      finding_count: 0,
      decided_count: 0,
      exposure_count: 0,
      deadline: null,
    },
  },
  {
    id: ID(3),
    title: "2026/098117 Coğrafi bilgi sistemi lisans ve destek alımı",
    status: "draft",
    overview: {
      id: ID(3),
      created_at: "2026-07-08T09:00:00Z",
      document_count: 0,
      page_count: 0,
      finding_count: 0,
      decided_count: 0,
      exposure_count: 0,
      deadline: null,
    },
  },
  { id: ID(4), title: "2025/221904 Ağ anahtarı tedarik ve kurulum işi", status: "archived" },
];

export const ORNEK_PANEL: PanelData = {
  totalTenders: 4,
  reviewReady: 1,
  analyzing: 1,
  decided: 18,
  findings: 46,
  quota: [
    { label: "Doküman", used: 52, limit: 60 },
    { label: "Sayfa", used: 252, limit: 390 },
  ],
  periodEnd: "2026-07-31T23:59:59Z",
  deadlines: [
    {
      id: "d1",
      tenderId: ID(1),
      tenderTitle: ORNEK_IHALELER[0].title,
      label: "Son teklif verme tarihi",
      valueText: "18.08.2026 saat 10:30",
      date: new Date(2026, 7, 18),
      page: 3,
      section: "1.2",
    },
    {
      id: "d2",
      tenderId: ID(1),
      tenderTitle: ORNEK_IHALELER[0].title,
      label: "Teslim süresi",
      valueText: "Sözleşme imzasından itibaren 120 takvim günü",
      date: null,
      page: 12,
      section: "9.1",
    },
  ],
  exposures: [
    {
      id: "e1",
      tenderId: ID(1),
      tenderTitle: ORNEK_IHALELER[0].title,
      text: "İstekli, son beş yıl içinde tek sözleşmeye dayalı olarak teklif bedelinin %70'inden az olmamak üzere iş deneyimini belgelemek zorundadır.",
      source: "compliance",
      status: "pending",
      page: 44,
      section: "7.5.1",
    },
    {
      id: "e2",
      tenderId: ID(1),
      tenderTitle: ORNEK_IHALELER[0].title,
      text: "Geçici teminat mektubunun süresi (90 gün), teklif geçerlilik süresini (120 gün) kapsamıyor.",
      source: "risk",
      status: "approved",
      page: 24,
      section: "7.3.2",
    },
  ],
  exposuresTotal: 2,
  exposureTenders: 1,
  incompleteTenders: 0,
  unassessedTenders: 0,
  inProgress: [{ id: ID(2), title: ORNEK_IHALELER[1].title }],
};

export const BOS_PANEL: PanelData = {
  ...ORNEK_PANEL,
  totalTenders: 0,
  reviewReady: 0,
  analyzing: 0,
  decided: 0,
  findings: 0,
  deadlines: [],
  exposures: [],
  exposuresTotal: 0,
  exposureTenders: 0,
  inProgress: [],
};

function risk(
  id: string,
  text: string,
  severity: "high" | "medium" | "low",
  category: "penalty" | "other",
  page: number,
  section: string,
  status: ReviewStatus,
): FindingItem {
  return toFindingItem("risks", {
    id,
    document_id: ID(1),
    text,
    severity,
    category,
    source: { page, section, quote: text, bbox: null },
    review: { status, reviewed_at: null, reviewed_by: null },
  } as unknown as Parameters<typeof toFindingItem>[1]);
}

export const ORNEK_BULGULAR: FindingItem[] = [
  risk("b1", "Yüklenici, teslim gecikmesinin her takvim günü için sözleşme bedelinin binde 3'ü oranında gecikme cezası öder.", "high", "penalty", 42, "4.3.1", "pending"),
  risk("b2", "İşin hiçbir kısmı alt yükleniciye yaptırılamaz.", "medium", "other", 31, "7.4.1", "approved"),
  risk("b3", "Teminat mektupları kesin kabulden 30 gün sonra iade edilir.", "low", "other", 9, "7.5", "rejected"),
  risk("b4", "Ödeme, hakediş onayından sonra 45 gün içinde yapılır.", "medium", "other", 38, "11.2", "edited"),
];
