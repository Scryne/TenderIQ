"use client";

import {
  CalendarDays,
  Check,
  CircleCheck,
  FileText,
  History,
  MessageSquare,
  Pencil,
  TriangleAlert,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";

import { EvidenceQuote } from "@/components/evidence";
import { FindingBadge } from "@/components/review/finding-queue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  CATEGORY_LABELS,
  REVIEW_STATUS,
  RISK_CATEGORY_LABELS,
  type FindingItem,
  type ReviewAction,
} from "@/lib/findings";
import { formatDateTimeMedium } from "@/lib/format";
import { cn } from "@/lib/utils";

const TONE_TEXT = {
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  info: "text-info",
  neutral: "text-ink-2",
} as const;

const SEVERITY_NOTE: Record<string, string> = {
  high: "Onaylarsanız rapora eleme riski olarak girer.",
  medium: "Fiyatı ve planı etkileyebilir.",
  low: "Sözleşme sürecinde akılda tutun.",
};

/** Kararı değiştirecek bilgi: risk etkisi, uygunluk gerekçesi, süre ya da zorunluluk. */
function reasonOf({ finding, tag, mandatory }: FindingItem): {
  icon: LucideIcon;
  title: string;
  text: string;
} {
  if ("severity" in finding) {
    return {
      icon: TriangleAlert,
      title: `${tag.label}, ${(RISK_CATEGORY_LABELS[finding.category] ?? finding.category).toLocaleLowerCase("tr-TR")}`,
      text: SEVERITY_NOTE[finding.severity] ?? "",
    };
  }
  if ("rationale" in finding) {
    return {
      icon: tag.tone === "success" ? CircleCheck : TriangleAlert,
      title: tag.label,
      text: finding.rationale,
    };
  }
  if ("value_text" in finding) {
    return { icon: CalendarDays, title: finding.value_text, text: tag.label };
  }
  return {
    icon: FileText,
    title: mandatory ? "Zorunlu" : "Koşullu",
    text: mandatory
      ? `${tag.label}. Eksik olursa teklif değerlendirme dışı kalabilir.`
      : `${tag.label}. Yalnız ilgili koşul sizin için geçerliyse gerekir.`,
  };
}

/** Seçili bulgunun kararı: başlık, şartnamedeki cümle, gerekçe ve eylemler. */
export function DecisionPanel({
  item,
  position,
  total,
  documentName,
  siblings,
  canWrite,
  onAct,
  onEdit,
  onComments,
  onHistory,
  onSelect,
  className,
}: {
  item: FindingItem;
  position: number;
  total: number;
  documentName: string | null;
  /** Şartnamenin aynı paragrafından çıkan öbür bulgular. */
  siblings: FindingItem[];
  canWrite: boolean;
  onAct: (action: ReviewAction) => void;
  onEdit: () => void;
  onComments: () => void;
  onHistory: () => void;
  onSelect: (item: FindingItem) => void;
  className?: string;
}) {
  const { finding } = item;
  const reason = reasonOf(item);
  const reviewedAt = finding.review?.reviewed_at;
  return (
    <section
      aria-label="Karar"
      className={cn("flex scroll-slim flex-col gap-3.5 px-[18px] pt-[18px] pb-6", className)}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="brand">{CATEGORY_LABELS[item.category]}</Badge>
        {item.status !== "pending" && <FindingBadge item={item} />}
        <span className="ml-auto text-sm text-ink-2">
          {position} / {total}
        </span>
      </div>
      <h2
        aria-live="polite"
        className={cn(
          "font-medium wrap-anywhere",
          item.title.length > 220 ? "text-base leading-[1.45]" : "text-xl leading-[1.3]",
        )}
      >
        {item.title}
      </h2>
      <EvidenceQuote
        quote={finding.source.quote}
        page={finding.source.page}
        section={finding.source.section}
        documentName={documentName}
      />
      <div className="flex gap-3 rounded-[14px] bg-surface-2 px-4 py-3">
        <reason.icon
          aria-hidden
          className={cn("mt-0.5 size-[18px] shrink-0", TONE_TEXT[item.tag.tone])}
          strokeWidth={1.9}
        />
        <div className="min-w-0">
          <p className="font-semibold break-words">{reason.title}</p>
          <p className="text-sm break-words text-ink-2">{reason.text}</p>
        </div>
      </div>

      {canWrite && (
        <div className="grid grid-cols-2 gap-[7px]">
          {item.status === "pending" ? (
            <>
              <Button variant="brand" size="lg" title="Onayla" onClick={() => onAct("approve")}>
                <Check aria-hidden strokeWidth={2.4} />
                Onayla
              </Button>
              <Button variant="secondary" size="lg" title="Reddet" onClick={() => onAct("reject")}>
                <X aria-hidden />
                Reddet
              </Button>
            </>
          ) : (
            <>
              {item.status === "rejected" ? (
                <Button variant="brand" size="lg" title="Onayla" onClick={() => onAct("approve")}>
                  <Check aria-hidden strokeWidth={2.4} />
                  Onayla
                </Button>
              ) : (
                <Button variant="secondary" size="lg" title="Reddet" onClick={() => onAct("reject")}>
                  <X aria-hidden />
                  Reddet
                </Button>
              )}
              <Button variant="secondary" size="lg" onClick={() => onAct("reset")}>
                <Undo2 aria-hidden />
                Kararı geri al
              </Button>
            </>
          )}
          <Button variant="secondary" size="lg" onClick={onEdit}>
            <Pencil aria-hidden />
            Düzelt
          </Button>
          <Button variant="secondary" size="lg" onClick={onComments}>
            <MessageSquare aria-hidden />
            Yorum yaz
          </Button>
        </div>
      )}

      {siblings.length > 0 && (
        <div className="border-t border-border pt-3">
          <h3 className="font-semibold">Aynı maddeden çıkanlar</h3>
          <ul className="mt-1">
            {siblings.map((sibling) => (
              <li key={sibling.id}>
                <button
                  type="button"
                  onClick={() => onSelect(sibling)}
                  className="flex w-full items-start gap-2.5 rounded-sm py-1.5 text-left text-ink-2 hover:text-ink-1"
                >
                  <Badge className="mt-px">{CATEGORY_LABELS[sibling.category]}</Badge>
                  <span className="line-clamp-2 min-w-0 leading-snug break-words">
                    {sibling.title}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="border-t border-border pt-3">
        <h3 className="font-semibold">Geçmiş</h3>
        <p className="mt-0.5 text-sm text-ink-2">
          {item.status === "pending"
            ? "Analizle oluşturuldu, henüz karar yok."
            : `${REVIEW_STATUS[item.status].label}${reviewedAt == null ? "" : `, ${formatDateTimeMedium(reviewedAt)}`}.`}
        </p>
        <div className="mt-2 -ml-3 flex flex-wrap">
          <Button variant="ghost" size="sm" onClick={onHistory}>
            <History aria-hidden />
            Düzenleme geçmişi
          </Button>
          {!canWrite && (
            <Button variant="ghost" size="sm" onClick={onComments}>
              <MessageSquare aria-hidden />
              Yorumlar
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
