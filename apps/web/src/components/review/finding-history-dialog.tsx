"use client";

/** Bulgu düzenleme geçmişi: AuditLog kayıtlarının dökümü. */

import { InlineError } from "@/components/states";
import { useFindingHistory } from "@/components/review/use-finding-review";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  COMPLIANCE_STATUS,
  DELIVERABLE_KIND_LABELS,
  REQUIREMENT_KIND_LABELS,
  RISK_CATEGORY_LABELS,
  RISK_SEVERITY,
  TIMELINE_KIND_LABELS,
  type FindingKind,
} from "@/lib/findings";
import { userMessage } from "@/lib/errors";
import { formatDateTimeMedium } from "@/lib/format";

export type HistoryTarget = { kind: FindingKind; findingId: string; title: string };

const ACTION_LABELS: Record<string, string> = {
  "finding.approved": "Onaylandı",
  "finding.rejected": "Reddedildi",
  "finding.edited": "Düzeltildi",
  "finding.review_reset": "İnceleme geri alındı",
  "finding.commented": "Yorum eklendi",
};

const FIELD_LABELS: Record<string, string> = {
  text: "Metin",
  name: "Ad",
  kind: "Tür",
  is_mandatory: "Zorunluluk",
  severity: "Önem",
  category: "Kategori",
  label: "Öğe",
  value_text: "Değer",
  status: "Durum",
  rationale: "Gerekçe",
};

/** Enum/bool değerlerini TR etikete çevirir; bilinmeyen değer olduğu gibi kalır. */
function valueLabel(value: unknown): string {
  if (value === true) return "Evet";
  if (value === false) return "Hayır";
  const key = String(value);
  const fromDicts =
    REQUIREMENT_KIND_LABELS[key] ??
    DELIVERABLE_KIND_LABELS[key] ??
    TIMELINE_KIND_LABELS[key] ??
    RISK_CATEGORY_LABELS[key] ??
    RISK_SEVERITY[key]?.label ??
    COMPLIANCE_STATUS[key]?.label;
  return fromDicts ?? key;
}

type Changes = Record<string, { from: unknown; to: unknown }>;

export function FindingHistoryDialog({
  target,
  onClose,
}: {
  target: HistoryTarget | null;
  onClose: () => void;
}) {
  const history = useFindingHistory(target?.kind ?? "requirement", target?.findingId ?? null);

  return (
    <Dialog open={target !== null} onOpenChange={(open) => open || onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Düzenleme geçmişi</DialogTitle>
          <DialogDescription className="line-clamp-2">{target?.title}</DialogDescription>
        </DialogHeader>

        <DialogBody className="flex flex-col gap-2">
            {history.isPending && target !== null ? (
              <>
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </>
            ) : history.isError ? (
              <InlineError
                message={userMessage(history.error)}
                onRetry={() => void history.refetch()}
              />
            ) : (history.data?.length ?? 0) === 0 ? (
              <p className="rounded-md bg-surface-2 p-4 text-ink-2">
                Henüz inceleme kaydı yok; bulgu çıkarımdan geldiği hâliyle duruyor.
              </p>
            ) : (
              history.data?.map((entry) => {
                const changes = (entry.meta?.changes ?? null) as Changes | null;
                return (
                  <div key={entry.id} className="rounded-md bg-surface-2 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">
                        {ACTION_LABELS[entry.action] ?? entry.action}
                      </span>
                      <span className="text-sm text-ink-2">
                        {formatDateTimeMedium(entry.created_at)}
                      </span>
                    </div>
                    {changes !== null && (
                      <ul className="mt-1.5 flex flex-col gap-0.5">
                        {Object.entries(changes).map(([field, change]) => (
                          <li key={field} className="break-words">
                            <span className="font-medium">
                              {FIELD_LABELS[field] ?? field}:
                            </span>{" "}
                            <del className="text-ink-2">{valueLabel(change.from)}</del>{" "}
                            yerine <ins className="no-underline">{valueLabel(change.to)}</ins>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })
            )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
