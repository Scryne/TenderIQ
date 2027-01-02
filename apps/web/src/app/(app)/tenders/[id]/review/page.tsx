"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, FileQuestion, FileText, ScanText } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { SegmentBar } from "@/components/metric";
import type { PdfMark } from "@/components/pdf/pdf-sheet";
import { DecisionPanel } from "@/components/review/decision-panel";
import { EditFindingDialog, type EditTarget } from "@/components/review/edit-finding-dialog";
import { ExportDialog } from "@/components/review/export-dialog";
import {
  FindingCommentsDialog,
  type CommentsTarget,
} from "@/components/review/finding-comments-dialog";
import {
  FindingHistoryDialog,
  type HistoryTarget,
} from "@/components/review/finding-history-dialog";
import {
  FindingQueue,
  NO_FILTERS,
  type QueueFilters,
} from "@/components/review/finding-queue";
import { useFindingReview } from "@/components/review/use-finding-review";
import { EmptyState, InlineError } from "@/components/states";
import { AnalysisNotice, useTenderAnalysis } from "@/components/tenders/analysis-notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { userMessage } from "@/lib/errors";
import {
  CATEGORY_LABELS,
  CATEGORY_TO_KIND,
  COMPLIANCE_STATUS,
  DELIVERABLE_KIND_LABELS,
  REQUIREMENT_KIND_LABELS,
  RISK_SEVERITY,
  TIMELINE_KIND_LABELS,
  sourceBbox,
  type FindingCategory,
  type FindingItem,
  type ReviewAction,
} from "@/lib/findings";
import { daysUntil, formatDeadline, formatNumber, parseDay } from "@/lib/format";
import { useTenderOverviews } from "@/lib/overview";
import { useCanWrite } from "@/lib/session";
import { useDocumentPdf } from "@/lib/use-document-pdf";
import { useNow } from "@/lib/use-now";
import { CATEGORIES, useTenderFindings } from "@/lib/use-tender-findings";

// PDF.js yalnız tarayıcıda yüklenir (worker + canvas).
const PdfViewer = dynamic(() => import("@/components/pdf/pdf-viewer").then((m) => m.PdfViewer), {
  ssr: false,
  loading: () => <DeskSkeleton />,
});

const KIND_LABELS: Record<FindingCategory, Record<string, string | { label: string }>> = {
  requirements: REQUIREMENT_KIND_LABELS,
  deliverables: DELIVERABLE_KIND_LABELS,
  risks: RISK_SEVERITY,
  timeline: TIMELINE_KIND_LABELS,
  compliance: COMPLIANCE_STATUS,
};

/** Türe göre süzgeç değeri: risk önemi, uygunluk durumu ya da bulgu türü. */
function kindOf({ finding }: FindingItem): string {
  if ("severity" in finding) return finding.severity;
  if ("status" in finding) return finding.status;
  return finding.kind;
}

function isCategory(value: string | null): value is FindingCategory {
  return CATEGORIES.some((category) => category === value);
}

/** Açık dokümandaki bulguların sayfa işaretleri; reddedilenler çizilmez. */
function useMarks(items: FindingItem[], documentId: string | undefined): PdfMark[] {
  return useMemo(
    () =>
      items
        .filter((item) => item.finding.document_id === documentId && item.status !== "rejected")
        .map((item) => ({
          id: item.id,
          page: item.finding.source.page,
          quote: item.finding.source.quote,
          bbox: sourceBbox(item.finding.source),
          risk: item.exposure,
        })),
    [items, documentId],
  );
}

function DeskSkeleton() {
  return (
    <div className="h-full overflow-hidden px-6 pt-14">
      <Skeleton className="mx-auto aspect-[595/842] w-full max-w-[860px]" />
    </div>
  );
}

export default function TenderReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: tenderId } = use(params);
  const search = useSearchParams();
  const now = useNow();
  const canWrite = useCanWrite();

  const [filters, setFilters] = useState<QueueFilters>(() => {
    const category = search.get("tur");
    return { category: isCategory(category) ? category : "all", ...NO_FILTERS };
  });
  const [selectedId, setSelectedId] = useState<string | null>(() => search.get("bulgu"));
  const [view, setView] = useState<{ documentId: string; page: number } | null>(null);
  // Aynı bulguya yeniden tıklamak da işareti görünür alana getirir.
  const [focusCount, setFocusCount] = useState(0);
  const [checked, setChecked] = useState<Set<string> | null>(null);
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
  const [commentsTarget, setCommentsTarget] = useState<CommentsTarget | null>(null);
  const [historyTarget, setHistoryTarget] = useState<HistoryTarget | null>(null);
  const deskRef = useRef<HTMLElement>(null);

  const { act, edit, bulk } = useFindingReview(tenderId);
  const analysis = useTenderAnalysis(tenderId);
  const findings = useTenderFindings(tenderId);
  const overview = useTenderOverviews().data?.find((item) => item.id === tenderId);

  const tender = useQuery({
    queryKey: ["tender", tenderId],
    queryFn: async () => {
      const { data, error, response } = await api.GET("/api/v1/tenders/{tender_id}", {
        params: { path: { tender_id: tenderId } },
      });
      if (response.status === 404) return null;
      if (error !== undefined) throw new Error("İhale yüklenemedi.");
      return data;
    },
  });
  const documents = useQuery({
    queryKey: ["documents", tenderId],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/tenders/{tender_id}/documents", {
        params: { path: { tender_id: tenderId } },
      });
      if (error !== undefined) throw new Error("Dokümanlar yüklenemedi.");
      return data;
    },
  });

  const { items } = findings;
  const rows = items.filter(
    (item) =>
      (filters.category === "all" || item.category === filters.category) &&
      (filters.review === "all" || item.status === filters.review) &&
      (filters.kind === "all" || kindOf(item) === filters.kind) &&
      (!filters.mandatory || item.mandatory),
  );
  // Seçim listede yoksa (ilk açılış, süzgeç) ilk bekleyen bulgu gelir.
  const selected =
    rows.find((item) => item.id === selectedId) ??
    rows.find((item) => item.status === "pending") ??
    rows[0] ??
    null;
  const decided = items.filter((item) => item.status !== "pending").length;

  const pdfDocuments = (documents.data ?? []).filter(
    (item) => item.content_type === "application/pdf" && item.status === "uploaded",
  );
  const source = selected?.finding.source;
  const shown =
    view ??
    (selected !== null && source !== undefined
      ? { documentId: selected.finding.document_id, page: source.page }
      : pdfDocuments[0] === undefined
        ? null
        : { documentId: pdfDocuments[0].id, page: 1 });
  const shownDocument = documents.data?.find((item) => item.id === shown?.documentId);
  const isPdf = pdfDocuments.some((item) => item.id === shown?.documentId);
  const file = useDocumentPdf(shown?.documentId ?? null, isPdf);

  const marks = useMarks(items, shown?.documentId);

  function select(item: FindingItem) {
    setSelectedId(item.id);
    setView(null);
    setFocusCount((count) => count + 1);
  }

  /** Kuyruk dışından seçim (PDF işareti, aynı madde): süzgeç gizliyorsa kaldırılır. */
  function jumpTo(id: string) {
    const item = items.find((candidate) => candidate.id === id);
    if (item === undefined) return;
    if (!rows.some((row) => row.id === id)) changeFilters({ category: "all", ...NO_FILTERS });
    select(item);
  }

  function changeFilters(next: QueueFilters) {
    setFilters(next);
    setView(null);
    // Gizlenen bir bulgu görülmeden toplu karara girmesin.
    setChecked((previous) => (previous === null ? null : new Set()));
  }

  function decide(item: FindingItem, action: ReviewAction) {
    const index = rows.findIndex((row) => row.id === item.id);
    const queue = [...rows.slice(index + 1), ...rows.slice(0, index)];
    const next = queue.find((row) => row.status === "pending");
    if (action !== "reset" && item.status === "pending" && next !== undefined) select(next);
    act
      .mutateAsync({ category: item.category, id: item.id, action })
      .then(() => {
        if (action === "reset") {
          toast.success("Karar geri alındı.", { id: "karar" });
          return;
        }
        toast.success(action === "approve" ? "Bulgu onaylandı." : "Bulgu reddedildi.", {
          id: "karar",
          action: {
            label: "Geri al",
            onClick: () => {
              act.mutate({ category: item.category, id: item.id, action: "reset" });
              setSelectedId(item.id);
              setView(null);
            },
          },
        });
      })
      // Hata bildirimi ve geri sarma mutasyonun kendisinde. Kullanıcı başka yere geçmediyse
      // kararı kaydedilemeyen bulguya dönülür; yoksa hangisinin kaldığı belli olmaz.
      .catch(() => setSelectedId((current) => (current === next?.id ? item.id : current)));
  }

  const index = selected === null ? -1 : rows.indexOf(selected);
  const previous = rows[index - 1];
  const following = rows[index + 1];
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, [role=dialog], [role=listbox], [role=menu]")) return;
      const next = event.key === "j" ? following : event.key === "k" ? previous : undefined;
      if (next !== undefined) select(next);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previous, following]);

  if (tender.data === null) {
    return (
      <EmptyState
        icon={FileQuestion}
        title="İhale bulunamadı"
        description="Bu ihale silinmiş ya da çalışma alanınıza ait değil. İhaleler listesinden devam edin."
        action={
          <Button asChild variant="raised">
            <Link href="/tenders">İhalelerime dön</Link>
          </Button>
        }
        className="m-4"
      />
    );
  }

  const deadline = overview?.deadline;
  const due = deadline?.due_date == null ? null : parseDay(deadline.due_date);
  const kindOptions =
    filters.category === "all"
      ? []
      : Object.entries(KIND_LABELS[filters.category]).map(([value, option]) => ({
          value,
          label: typeof option === "string" ? option : option.label,
        }));
  const emptyText =
    filters.category === "compliance"
      ? "Uygunluk, belge işlenirken tanımlı olan yetkinlik profiline göre çıkarılır. Profili sonradan yazdıysanız belgeyi yeniden yükleyin."
      : analysis.data?.complete === true
        ? "Bu şartnamede bu türden bir madde bulunamadı."
        : "İşlenen bölümlerde bu türden bir madde bulunamadı; analiz eksiksiz olmadığı için şartnameyi elle de kontrol edin.";

  return (
    <>
      <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2.5 border-b border-border px-4 py-3 lg:px-[22px]">
        <Button asChild variant="secondary" size="icon" aria-label="İhaleye dön" title="İhaleye dön">
          <Link href={`/tenders/${tenderId}`}>
            <ArrowLeft aria-hidden />
          </Link>
        </Button>
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="truncate text-xl font-medium" title={tender.data?.title}>
            {tender.data?.title ?? "İhale"}
          </h1>
          <p className="truncate text-sm text-ink-2">
            {deadline == null
              ? canWrite
                ? "Her bulguyu kaynağında doğrulayın"
                : "İzleyici rolü karar veremez"
              : `${deadline.label}: ${deadline.value_text}`}
          </p>
        </div>
        {due !== null && daysUntil(due, now) >= 0 && (
          <Badge tone="brand" className="max-sm:hidden">
            {formatDeadline(due, now)}
          </Badge>
        )}
        <div className="flex items-center gap-3 max-sm:w-full">
          {items.length > 0 && (
            <div
              role="progressbar"
              aria-label="Karar verilen bulgular"
              aria-valuemin={0}
              aria-valuemax={items.length}
              aria-valuenow={decided}
              aria-valuetext={`${items.length} bulgudan ${decided} tanesine karar verildi`}
              className="flex items-center gap-2.5 max-sm:flex-1"
            >
              <span className="text-sm whitespace-nowrap text-ink-2">
                {formatNumber(decided)} / {formatNumber(items.length)} karar
              </span>
                <SegmentBar
                  value={decided}
                  max={items.length}
                  segments={28}
                  className="w-[170px] max-xl:w-24 max-sm:flex-1"
                />
            </div>
          )}
          {canWrite && <ExportDialog tenderId={tenderId} />}
        </div>
      </header>

      <div className="grid min-h-0 flex-1 max-lg:flex max-lg:flex-col lg:grid-cols-[300px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1.15fr)_minmax(0,1fr)] xl:grid-cols-[330px_minmax(0,1fr)_340px] xl:grid-rows-1">
        <FindingQueue
          className="border-border max-lg:order-3 max-lg:border-t lg:row-span-2 xl:row-span-1"
          items={items}
          rows={rows}
          filters={filters}
          onFiltersChange={changeFilters}
          kindOptions={kindOptions}
          selectedId={selected?.id ?? null}
          onSelect={(item) => {
            select(item);
            // Telefonda masa listenin üstündedir; seçilen kaynak görünür olmalı.
            if (window.innerWidth < 1024) deskRef.current?.scrollIntoView({ block: "start" });
          }}
          checked={checked}
          onCheckedChange={canWrite ? setChecked : undefined}
          onBulk={(action) =>
            bulk.mutate(
              {
                action,
                items: rows
                  .filter((row) => checked?.has(row.id))
                  .map(({ category, id }) => ({ category, id })),
              },
              { onSuccess: () => setChecked(null) },
            )
          }
          bulkPending={bulk.isPending}
          pending={findings.isPending}
          emptyText={emptyText}
          unavailable={
            filters.category === "all"
              ? findings.failed.length > 0
              : findings.failed.includes(filters.category)
          }
          notice={
            <>
              <AnalysisNotice tenderId={tenderId} className="mt-2" />
              {findings.failed.length > 0 && (
                <InlineError
                  className="mt-2"
                  message={`Yüklenemeyen tür: ${findings.failed.map((key) => CATEGORY_LABELS[key]).join(", ")}.`}
                  onRetry={findings.retry}
                />
              )}
            </>
          }
        />

        <section
          ref={deskRef}
          aria-label="Şartname"
          className="relative min-h-0 scroll-mt-2 bg-surface-3 max-lg:order-1 max-lg:h-[54dvh] max-lg:shrink-0"
        >
          {shownDocument !== undefined && (
            <div className="pointer-events-none absolute inset-x-3.5 top-2.5 z-10 flex pr-36">
              {pdfDocuments.length > 1 && isPdf ? (
                <Select
                  value={shownDocument.id}
                  onValueChange={(documentId) => setView({ documentId, page: 1 })}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label="Görüntülenen doküman"
                    className="pointer-events-auto min-w-0 rounded-full border-0 bg-overlay font-semibold shadow-md"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {pdfDocuments.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.filename}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <p
                  title={shownDocument.filename}
                  className="pointer-events-auto flex h-8 min-w-0 items-center gap-2 rounded-full bg-overlay px-3.5 text-sm font-semibold shadow-md"
                >
                  <FileText aria-hidden className="size-4 shrink-0" strokeWidth={1.8} />
                  <span className="truncate">{shownDocument.filename}</span>
                </p>
              )}
            </div>
          )}
          {documents.isError || file.isError ? (
            <div className="grid h-full place-items-center p-6">
              <InlineError
                className="max-w-sm bg-surface"
                message={userMessage(documents.error ?? file.error)}
                onRetry={() => void (documents.isError ? documents.refetch() : file.refetch())}
              />
            </div>
          ) : isPdf && file.data !== undefined && shown !== null ? (
            <PdfViewer
              key={shown.documentId}
              file={file.data}
              page={shown.page}
              onPageChange={(page) => setView({ documentId: shown.documentId, page })}
              marks={marks}
              selectedId={selected?.id ?? null}
              focusKey={selected === null ? null : `${selected.id}:${focusCount}`}
              onMarkClick={jumpTo}
            />
          ) : isPdf || documents.isPending || findings.isPending ? (
            <DeskSkeleton />
          ) : (
            <div className="grid h-full place-items-center p-6 text-center">
              <div className="max-w-[40ch]">
                <ScanText aria-hidden className="mx-auto size-7 text-ink-2" strokeWidth={1.5} />
                <p className="mt-3 text-lg font-semibold">
                  {selected === null ? "Gösterilecek PDF yok" : "Bu doküman türünde sayfa görüntüsü yok"}
                </p>
                <p className="mt-1 text-ink-2">
                  {selected === null
                    ? "PDF şartname yüklediğinizde sayfaları burada açılır."
                    : "Word ve Excel dosyalarında sayfa çizilemiyor. Maddenin şartnamedeki cümlesi karar bölümünde yazıyor."}
                </p>
              </div>
            </div>
          )}
        </section>

        {selected !== null ? (
          <DecisionPanel
            key={selected.id}
            className="min-h-0 overflow-y-auto border-border max-xl:border-t max-lg:order-2 max-lg:border-t-0 xl:border-l"
            item={selected}
            position={index + 1}
            total={rows.length}
            documentName={
              (documents.data?.length ?? 0) > 1
                ? (documents.data?.find((item) => item.id === selected.finding.document_id)
                    ?.filename ?? null)
                : null
            }
            siblings={items
              .filter(
                (item) =>
                  item.id !== selected.id &&
                  item.finding.source.element_id === selected.finding.source.element_id,
              )
              .slice(0, 6)}
            canWrite={canWrite}
            onAct={(action) => decide(selected, action)}
            onEdit={() =>
              setEditTarget({ category: selected.category, finding: selected.finding } as EditTarget)
            }
            onComments={() =>
              setCommentsTarget({
                kind: CATEGORY_TO_KIND[selected.category],
                findingId: selected.id,
                title: selected.title,
              })
            }
            onHistory={() =>
              setHistoryTarget({
                kind: CATEGORY_TO_KIND[selected.category],
                findingId: selected.id,
                title: selected.title,
              })
            }
            onSelect={(item) => jumpTo(item.id)}
          />
        ) : (
          <section
            aria-label="Karar"
            className="p-[18px] max-xl:border-t max-xl:border-border max-lg:order-2 xl:border-l xl:border-border"
          >
            {findings.isPending ? (
              <div className="flex flex-col gap-3.5" aria-busy>
                <Skeleton className="h-6 w-24 rounded-full" />
                <Skeleton className="h-16" />
                <Skeleton className="h-28 rounded-[14px]" />
              </div>
            ) : (
              <p className="text-ink-2">
                Bir bulgu seçildiğinde şartnamedeki cümlesi ve karar düğmeleri burada görünür.
              </p>
            )}
          </section>
        )}
      </div>

      <EditFindingDialog
        target={editTarget}
        onClose={() => setEditTarget(null)}
        pending={edit.isPending}
        // Pencere yalnız kayıt başarılıysa kapanır; hatada yazılan metin kalır.
        onSubmit={(variables) => edit.mutate(variables, { onSuccess: () => setEditTarget(null) })}
      />
      <FindingCommentsDialog
        target={commentsTarget}
        canWrite={canWrite}
        onClose={() => setCommentsTarget(null)}
      />
      <FindingHistoryDialog target={historyTarget} onClose={() => setHistoryTarget(null)} />
    </>
  );
}
