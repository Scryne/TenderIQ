"use client";

import { Check, FilePlus2, FileStack, LoaderCircle, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";

import { SegmentBar } from "@/components/metric";
import { FilterEmptyState, EmptyState, ErrorState, RowListSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { formatDayMonth, formatDeadline, formatNumber, parseDay } from "@/lib/format";
import type { TenderOverview } from "@/lib/overview";
import { tenderStatusMeta } from "@/lib/tenders";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

export type TenderRow = {
  id: string;
  title: string;
  status: string;
  /** Sayılar ayrı uçtan gelir; gelmediyse satır yine açılır. */
  overview?: TenderOverview;
};

const SEGMENTS = [
  { value: "all", label: "Tümü" },
  { value: "review_ready", label: "İncelemeye hazır" },
  { value: "analyzing", label: "Analiz ediliyor" },
  { value: "draft", label: "Taslak" },
  { value: "archived", label: "Arşiv" },
] as const;

/** İhale listesi; veri çekmez, yalnız gösterir. */
export function TenderListView({
  tenders,
  state,
  errorMessage,
  onRetry,
  newTenderAction,
  uploadAction,
  initialQuery = "",
  focusSearch = false,
}: {
  tenders: TenderRow[];
  state: "ready" | "loading" | "error";
  errorMessage?: string;
  onRetry?: () => void;
  newTenderAction: ReactNode;
  /** Listenin altındaki geniş yükleme alanı; izleyici rolünde verilmez. */
  uploadAction?: ReactNode;
  initialQuery?: string;
  focusSearch?: boolean;
}) {
  const now = useNow();
  const [segment, setSegment] = useState<string>("all");
  const [query, setQuery] = useState(initialQuery);

  const counts = useMemo(() => {
    const base: Record<string, number> = { all: tenders.length };
    for (const tender of tenders) base[tender.status] = (base[tender.status] ?? 0) + 1;
    return base;
  }, [tenders]);

  const needle = query.trim().toLocaleLowerCase("tr-TR");
  const filtered = tenders.filter(
    (tender) =>
      (segment === "all" || tender.status === segment) &&
      tender.title.toLocaleLowerCase("tr-TR").includes(needle),
  );

  if (state === "loading") return <RowListSkeleton />;

  if (state === "error") {
    return (
      <ErrorState
        title="İhaleler yüklenemedi"
        description={errorMessage ?? "Sunucuya ulaşılamıyor. Bağlantınızı kontrol edip yeniden deneyin."}
        onRetry={onRetry}
      />
    );
  }

  if (tenders.length === 0) {
    return (
      <EmptyState
        icon={FileStack}
        title="Henüz ihale projesi yok"
        description="Bir proje açıp şartnameyi yükleyin; gereksinim, belge, risk ve takvim analizi kendiliğinden başlar."
        action={newTenderAction}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label="İhale durumuna göre süz"
          value={segment}
          onValueChange={setSegment}
          options={SEGMENTS.map((item) => ({
            value: item.value,
            label: (
              <>
                {item.label}
                <span className="opacity-75">{formatNumber(counts[item.value] ?? 0)}</span>
              </>
            ),
          }))}
        />
        <div className="relative w-full sm:w-72">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-2"
            strokeWidth={1.9}
          />
          <Input
            type="search"
            autoFocus={focusSearch}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="İhale başlığında ara"
            aria-label="İhale başlığında ara"
            className="rounded-full pl-10"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <FilterEmptyState
          query={query.trim()}
          onReset={() => {
            setSegment("all");
            setQuery("");
          }}
        />
      ) : (
        <ul className="flex flex-col gap-2.5" aria-label="İhaleler">
          {filtered.map((tender) => (
            <TenderCard key={tender.id} tender={tender} now={now} />
          ))}
        </ul>
      )}
      <p role="status" className="sr-only">
        {formatNumber(tenders.length)} ihaleden {formatNumber(filtered.length)} tanesi gösteriliyor
      </p>
      {uploadAction}
    </div>
  );
}

function TenderCard({ tender, now }: { tender: TenderRow; now: Date }) {
  const { overview } = tender;
  const meta = tenderStatusMeta(tender.status);
  const ready = tender.status === "review_ready";
  const due = overview?.deadline?.due_date;
  const facts =
    overview === undefined
      ? [meta.hint]
      : [
          overview.document_count === 0
            ? "Şartname yüklenmedi"
            : `${formatNumber(overview.document_count)} doküman`,
          overview.page_count > 0 && `${formatNumber(overview.page_count)} sayfa`,
          overview.exposure_count > 0 && `${formatNumber(overview.exposure_count)} eleme riski`,
        ].filter((fact): fact is string => typeof fact === "string");

  return (
    <li className="grid items-center gap-x-6 gap-y-4 rounded-lg bg-surface-2 px-5 py-[18px] md:grid-cols-[minmax(0,1fr)_172px] xl:grid-cols-[96px_minmax(0,1.5fr)_minmax(200px,0.9fr)_180px]">
      <PageThumb pages={overview?.page_count ?? 0} documents={overview?.document_count ?? 0} />
      <div className="min-w-0">
        <Badge tone={meta.tone}>
          {ready && <Check aria-hidden strokeWidth={2.6} />}
          {tender.status === "analyzing" && <LoaderCircle aria-hidden className="animate-spin" />}
          {meta.label}
        </Badge>
        <h2 className="mt-2 text-[18px] leading-[1.28] font-medium tracking-[-0.015em] break-words">
          <Link href={`/tenders/${tender.id}`} className="rounded-sm hover:underline">
            {tender.title}
          </Link>
        </h2>
        <p className="mt-1 text-sm text-ink-2">{facts.join(", ")}</p>
      </div>
      <div className="min-w-0 max-md:order-3 md:max-xl:order-3 md:max-xl:col-span-2">
        {overview !== undefined && overview.finding_count > 0 ? (
          <>
            <p className="text-sm text-ink-2">
              {formatNumber(overview.decided_count)} / {formatNumber(overview.finding_count)} karar
              verildi
            </p>
            <SegmentBar
              value={overview.decided_count}
              max={overview.finding_count}
              segments={28}
              className="mt-1.5 h-[22px] max-xl:h-3.5"
            />
          </>
        ) : (
          <p className="text-sm text-ink-2">{meta.hint}</p>
        )}
        {due != null && (
          <p className="mt-1.5 text-sm text-ink-2">
            Son teklif {formatDayMonth(parseDay(due))},{" "}
            <span className="font-semibold text-ink-1">{formatDeadline(parseDay(due), now)}</span>
          </p>
        )}
      </div>
      <div className="flex gap-2 max-md:order-4 md:flex-col">
        {ready && (
          <Button asChild variant="brand" className="max-md:flex-1">
            <Link href={`/tenders/${tender.id}/review`}>Bulguları incele</Link>
          </Button>
        )}
        <Button asChild variant="raised" className="max-md:flex-1">
          <Link href={`/tenders/${tender.id}`}>
            {tender.status === "draft" ? "Şartname yükle" : "İhaleyi aç"}
          </Link>
        </Button>
      </div>
    </li>
  );
}

/** Şartname yığını: kâğıt sayısı doküman sayısını (en çok üç), rakam sayfayı söyler. */
function PageThumb({ pages, documents }: { pages: number; documents: number }) {
  const sheets = Math.min(3, documents);
  return (
    <div aria-hidden className="relative h-[120px] w-[96px] max-xl:hidden">
      {sheets === 0 ? (
        <div className="grid h-[112px] w-[80px] place-items-center rounded-[4px] border-[1.5px] border-dashed border-border-strong text-ink-3">
          <FilePlus2 className="size-5" strokeWidth={1.6} />
        </div>
      ) : (
        Array.from({ length: sheets }, (_, index) => (
          <div
            key={index}
            style={{
              transform: `translate(${(sheets - 1 - index) * 7}px, ${(sheets - 1 - index) * 4}px) rotate(${(sheets - 1 - index) * 3}deg)`,
            }}
            className="absolute inset-0 h-[112px] w-[80px] origin-bottom rounded-[4px] bg-paper px-2.5 py-3 shadow-md"
          >
            <div className="h-1 w-1/2 rounded-full bg-paper-ink-2/50" />
            {[100, 92, 96, 58, 100, 88, 70].map((width, line) => (
              <div
                key={line}
                style={{ width: `${width}%` }}
                className={cn(
                  "mt-[7px] h-[3px] rounded-full",
                  line === 1 || line === 2 ? "bg-evidence-strong" : "bg-paper-line",
                )}
              />
            ))}
            {index === sheets - 1 && pages > 0 && (
              <span className="absolute right-1.5 bottom-1 text-[11px] font-bold text-paper-ink">
                {formatNumber(pages)} s.
              </span>
            )}
          </div>
        ))
      )}
    </div>
  );
}
