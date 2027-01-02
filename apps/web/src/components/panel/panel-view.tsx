"use client";

import {
  ArrowRight,
  CalendarDays,
  Check,
  CircleCheck,
  FileStack,
  Search,
  TriangleAlert,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, type ReactNode } from "react";

import { SourceRef } from "@/components/evidence";
import { DotMatrix, Figure, Meter } from "@/components/metric";
import { Notice } from "@/components/notice";
import type { PdfMark } from "@/components/pdf/pdf-sheet";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState, ErrorState, InlineError } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CATEGORY_LABELS,
  sourceBbox,
  type ComplianceFinding,
  type FindingItem,
  type ReviewStatus,
  type TimelineFinding,
} from "@/lib/findings";
import {
  daysUntil,
  formatDate,
  formatDayMonth,
  formatDeadline,
  formatNumber,
  hourOf,
  parseDay,
} from "@/lib/format";
import type { TenderOverview } from "@/lib/overview";
import { useNow } from "@/lib/use-now";
import { CATEGORIES } from "@/lib/use-tender-findings";
import { cn } from "@/lib/utils";

const PageStack = dynamic(
  () => import("@/components/pdf/page-stack").then((module) => module.PageStack),
  { ssr: false },
);

export type DeadlineItem = {
  id: string;
  tenderId: string;
  tenderTitle: string;
  label: string;
  valueText: string;
  /** Serbest metinden ayrıştırılabildiyse tarih; ayrıştırılamadıysa null. */
  date: Date | null;
  page: number;
  section: string | null;
};

export type ExposureItem = {
  id: string;
  tenderId: string;
  tenderTitle: string;
  text: string;
  /** "risk" = sözleşme riski · "compliance" = karşılanmayan gereksinim. */
  source: "risk" | "compliance";
  status: ReviewStatus;
  page: number;
  section: string | null;
};

export type PanelData = {
  totalTenders: number;
  reviewReady: number;
  analyzing: number;
  decided: number;
  findings: number;
  quota: { label: string; used: number; limit: number | null }[];
  periodEnd: string | null;
  deadlines: DeadlineItem[];
  exposures: ExposureItem[];
  /** Kesilmemiş toplam; `exposures` sunucuda sınırlanır. */
  exposuresTotal: number;
  exposureTenders: number;
  /** İncelemeye hazır ama belgesi işlenememiş / uygunluğu bakılmamış ihaleler. */
  incompleteTenders: number;
  unassessedTenders: number;
  inProgress: { id: string; title: string }[];
};

/** Panelin öne çıkardığı ihale: teklif günü en yakın olan. */
export type FocusTender = {
  id: string;
  title: string;
  overview: TenderOverview;
  findings: FindingItem[];
  findingsPending: boolean;
  findingsFailed: boolean;
  onRetryFindings: () => void;
  pdfDocumentId: string | null;
  pdf: Blob | null;
};

const reviewHref = (tenderId: string, findingId?: string) =>
  `/tenders/${tenderId}/review${findingId === undefined ? "" : `?bulgu=${findingId}`}`;

/* ─────────────────────────────── Sayfa ──────────────────────────────────── */

export function PanelView({
  firstName = null,
  data,
  focus,
  state,
  errorMessage,
  onRetry,
  newTenderAction,
  reportAction,
  onApprove,
  approvingId = null,
}: {
  firstName?: string | null;
  data: PanelData | null;
  focus: FocusTender | null;
  state: "ready" | "loading" | "error";
  errorMessage?: string;
  onRetry?: () => void;
  newTenderAction: ReactNode;
  reportAction?: ReactNode;
  /** İzleyici rolünde verilmez; düğme çizilmez. */
  onApprove?: (item: ExposureItem) => void;
  approvingId?: string | null;
}) {
  const now = useNow();
  const hour = hourOf(now);
  const greeting = hour < 5 ? "İyi geceler" : hour < 11 ? "Günaydın" : hour < 18 ? "İyi günler" : "İyi akşamlar";

  return (
    <>
      <PageHeader
        title={firstName === null ? greeting : `${greeting}, ${firstName}`}
        description={
          data !== null
            ? statusLine(data, focus, now)
            : state === "loading"
              ? "İhaleleriniz hazırlanıyor."
              : undefined
        }
        actions={
          <>
            {data !== null && data.totalTenders > 0 && <TenderSearch />}
            {newTenderAction}
          </>
        }
      />
      {state === "error" ? (
        <ErrorState title="Panel yüklenemedi" description={errorMessage} onRetry={onRetry} />
      ) : data === null || state === "loading" ? (
        <PanelSkeleton />
      ) : data.totalTenders === 0 ? (
        <EmptyState
          icon={FileStack}
          title="Panel ilk ihalenizle açılır"
          description="Bir ihale projesi oluşturup şartnameyi yükleyin. Son teklif tarihleri ve eleme riski taşıyan maddeler burada toplanır."
          action={newTenderAction}
        />
      ) : (
        <PanelBody
          data={data}
          focus={focus}
          now={now}
          reportAction={reportAction}
          onApprove={onApprove}
          approvingId={approvingId}
        />
      )}
    </>
  );
}

function statusLine(data: PanelData, focus: FocusTender | null, now: Date): string {
  if (data.totalTenders === 0) return "İlk şartnamenizi yükleyerek başlayın.";
  const waiting = data.findings - data.decided;
  const decisions =
    waiting > 0
      ? `${formatNumber(waiting)} bulgu kararınızı bekliyor`
      : data.findings > 0
        ? "bütün bulgulara karar verdiniz"
        : data.analyzing > 0
          ? "analiz bitince bulgular burada toplanır"
          : "incelenecek bulgu yok";
  const due = focus?.overview.deadline?.due_date;
  const days = due == null ? null : daysUntil(parseDay(due), now);
  if (days === null || days < 0) return `${decisions.charAt(0).toLocaleUpperCase("tr-TR")}${decisions.slice(1)}.`;
  const when = days === 0 ? "bugün" : days === 1 ? "yarın" : `${formatNumber(days)} gün sonra`;
  return `En yakın teklif ${when}; ${decisions}.`;
}

function TenderSearch() {
  const router = useRouter();
  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const query = String(new FormData(event.currentTarget).get("q") ?? "").trim();
        router.push(query === "" ? "/tenders?ara" : `/tenders?ara=${encodeURIComponent(query)}`);
      }}
      className="hidden h-[38px] w-56 items-center gap-2 rounded-full bg-surface-2 px-3.5 text-ink-2 focus-within:outline-2 focus-within:outline-brand sm:flex"
    >
      <Search aria-hidden className="size-4 shrink-0" strokeWidth={1.9} />
      <input
        name="q"
        type="search"
        aria-label="İhalelerde ara"
        placeholder="İhalelerde ara"
        className="w-full bg-transparent text-ink-1 outline-none placeholder:text-ink-2"
      />
    </form>
  );
}

function PanelBody({
  data,
  focus,
  now,
  reportAction,
  onApprove,
  approvingId,
}: {
  data: PanelData;
  focus: FocusTender | null;
  now: Date;
  reportAction?: ReactNode;
  onApprove?: (item: ExposureItem) => void;
  approvingId: string | null;
}) {
  // İşlenemeyen belge ya da bakılmamış uygunluk "risk yok" demek değildir.
  const unknown =
    data.reviewReady === 0 || data.incompleteTenders > 0 || data.unassessedTenders > 0;
  const gaps = [
    data.incompleteTenders > 0 &&
      `${formatNumber(data.incompleteTenders)} ihalede en az bir belge işlenemedi`,
    data.unassessedTenders > 0 &&
      `${formatNumber(data.unassessedTenders)} ihalede uygunluk değerlendirilmedi (belge işlenirken yetkinlik profili tanımlı değildi)`,
  ].filter((gap): gap is string => gap !== false);

  const cell =
    "border-border max-lg:odd:pr-4 max-lg:even:border-l max-lg:even:pl-4 lg:border-l lg:px-5 lg:first:border-l-0 lg:first:pl-0";

  return (
    <div className="flex flex-col gap-3.5">
      <div className="grid grid-cols-2 gap-y-4 border-b border-border pb-4 lg:grid-cols-4">
        <Figure
          className={cell}
          label="Eleme riski"
          value={formatNumber(data.exposuresTotal)}
          unit="madde"
          tone={data.exposuresTotal > 0 ? "danger" : unknown ? "warning" : "success"}
          qualifier={
            data.exposuresTotal > 0
              ? `${formatNumber(data.exposureTenders)} ihalede`
              : data.reviewReady === 0
                ? "İncelenmiş ihale yok"
                : unknown
                  ? "Analiz eksik"
                  : "Açık madde yok"
          }
        >
          <DotMatrix
            className="max-sm:hidden"
            tone="danger"
            filled={data.exposuresTotal}
            total={Math.max(data.findings, data.exposuresTotal)}
          />
        </Figure>
        <Figure
          className={cell}
          label="İncelemeye hazır"
          value={formatNumber(data.reviewReady)}
          unit="ihale"
          qualifier={`Toplam ${formatNumber(data.totalTenders)} ihale içinde`}
        />
        <Figure
          className={cell}
          label="Verilen karar"
          value={formatNumber(data.decided)}
          unit={`/ ${formatNumber(data.findings)}`}
          qualifier={
            data.findings === 0
              ? "Henüz bulgu yok"
              : data.findings === data.decided
                ? "Bekleyen bulgu yok"
                : `${formatNumber(data.findings - data.decided)} bulgu bekliyor`
          }
        >
          <DotMatrix className="max-sm:hidden" filled={data.decided} total={data.findings} />
        </Figure>
        <Figure
          className={cell}
          label="Analiz sürüyor"
          value={formatNumber(data.analyzing)}
          unit="ihale"
          qualifier={data.analyzing === 0 ? "Bekleyen işlem yok" : "Bitince burada belirir"}
        />
      </div>

      {gaps.length > 0 && (
        <Notice tone="warning">Bu liste eksik olabilir: {gaps.join("; ")}.</Notice>
      )}

      <div className="grid gap-3.5 xl:grid-cols-[minmax(0,1fr)_372px]">
        {focus === null ? (
          <EmptyState
            icon={FileStack}
            title={data.analyzing > 0 ? "Analiz sürüyor" : "İncelemeye hazır ihale yok"}
            description={
              data.analyzing > 0
                ? "Bitince teklif tarihi en yakın ihale burada öne çıkar."
                : "Açık ihalelerinizden birine şartname yükleyin; analiz kendiliğinden başlar."
            }
            action={
              <Button asChild variant="raised">
                <Link href="/tenders">İhalelerime git</Link>
              </Button>
            }
          />
        ) : (
          <FocusCard focus={focus} now={now} reportAction={reportAction} />
        )}
        <ExposureCard
          data={data}
          unknown={unknown}
          onApprove={onApprove}
          approvingId={approvingId}
        />
      </div>

      {focus !== null && <FocusDetails focus={focus} />}

      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <DeadlineCard deadlines={data.deadlines} now={now} />
        <div className="flex flex-col gap-3.5">
          <Panelet title="Devam eden analizler">
            {data.inProgress.length === 0 ? (
              <p className="text-ink-2">Şu anda işlenen doküman yok.</p>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {data.inProgress.map((tender) => (
                  <li key={tender.id}>
                    <Link
                      href={`/tenders/${tender.id}`}
                      title={tender.title}
                      className="flex items-start gap-2.5 rounded-sm hover:underline"
                    >
                      <span
                        aria-hidden
                        className="animate-live mt-[7px] size-2 shrink-0 rounded-full bg-info"
                      />
                      <span className="line-clamp-2 min-w-0">{tender.title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panelet>
          {/* Masaüstünde aynı bilgi menüdeki plan kartındadır. */}
          <Panelet title="Bu dönemki kullanım" className="lg:hidden">
            <div className="flex flex-col gap-4">
              {data.quota.map((quota, index) => (
                <Meter
                  key={quota.label}
                  {...quota}
                  formatValue={formatNumber}
                  showThresholdNote={index === 0}
                />
              ))}
              <p className="flex items-center justify-between gap-3 text-sm text-ink-2">
                {data.periodEnd !== null && `${formatDate(data.periodEnd)} tarihinde yenilenir`}
                <Link href="/usage" className="font-semibold text-brand">
                  Planı yönet
                </Link>
              </p>
            </div>
          </Panelet>
        </div>
      </div>
    </div>
  );
}

function Panelet({
  title,
  aside,
  children,
  className,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn("min-w-0 rounded-lg border border-border px-5 py-[18px]", className)}
    >
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {aside !== undefined && <span className="shrink-0 text-sm text-ink-2">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

/* ───────────────────────── Öne çıkan ihale ──────────────────────────────── */

function FocusCard({
  focus,
  now,
  reportAction,
}: {
  focus: FocusTender;
  now: Date;
  reportAction?: ReactNode;
}) {
  const { overview, findings } = focus;
  const due = overview.deadline?.due_date;
  const days = due == null ? null : daysUntil(parseDay(due), now);
  const waiting = overview.finding_count - overview.decided_count;
  const documents = findings.filter((item) => item.category === "deliverables").length;

  // Yığın ve balon aynı bulguyu gösterir: önce eleme riski, sonra en çok bulgu taşıyan sayfalar.
  const onPdf = findings.filter(
    (item) => focus.pdfDocumentId === null || item.finding.document_id === focus.pdfDocumentId,
  );
  const headline = onPdf.find((item) => item.exposure) ?? onPdf.find((item) => item.category === "risks");
  const perPage = new Map<number, number>();
  for (const item of onPdf) {
    const page = item.finding.source.page;
    perPage.set(page, (perPage.get(page) ?? 0) + 1);
  }
  const ranked = [...perPage].sort((a, b) => b[1] - a[1]).map(([page]) => page);
  const pages =
    headline === undefined
      ? ranked
      : [
          headline.finding.source.page,
          ...ranked.filter((page) => page !== headline.finding.source.page),
        ];
  const marks: PdfMark[] = onPdf.map((item) => ({
    id: item.id,
    page: item.finding.source.page,
    quote: item.finding.source.quote,
    bbox: sourceBbox(item.finding.source),
    risk: item.exposure,
  }));

  return (
    <section
      aria-label={focus.title}
      className="relative flex min-w-0 flex-col overflow-hidden rounded-lg bg-surface-2"
    >
      <div className="grid flex-1 grid-cols-[minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_minmax(280px,46%)]">
        <div className="flex min-w-0 flex-col items-start px-5 pt-[18px] pb-5">
          <Badge tone="success">
            <Check aria-hidden strokeWidth={2.6} />
            İncelemeye hazır
          </Badge>
          <h2 className="mt-3 text-[24px] leading-[1.2] font-medium tracking-[-0.025em] wrap-anywhere">
            <Link href={`/tenders/${focus.id}`} className="hover:underline">
              {focus.title}
            </Link>
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            {formatNumber(overview.document_count)} doküman,{" "}
            {overview.page_count > 0 && `${formatNumber(overview.page_count)} sayfa, `}
            {formatNumber(overview.finding_count)} bulgu
          </p>
          <dl className="mt-auto flex flex-wrap gap-x-5 gap-y-3 pt-6 pb-[18px] [@media(max-height:820px)]:mt-0">
            {days !== null && (
              <FocusNumber
                label={days >= 0 ? "Zarfın kapanmasına" : "Teklif günü geçeli"}
                value={Math.abs(days)}
                unit="gün"
                brand={days >= 0}
              />
            )}
            <FocusNumber label="Karar bekleyen" value={waiting} unit="bulgu" />
            {!focus.findingsPending && (
              <FocusNumber label="Zarfa girecek" value={documents} unit="belge" />
            )}
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="brand">
              <Link href={reviewHref(focus.id)}>
                Bulguları incele
                <ArrowRight aria-hidden />
              </Link>
            </Button>
            {reportAction}
          </div>
        </div>
        <div className="relative min-h-[300px] max-md:order-first max-md:hidden">
          <PageStack file={focus.pdf} pages={pages} marks={marks} />
          {headline !== undefined && (
            <Link
              href={reviewHref(focus.id, headline.id)}
              className="absolute right-5 bottom-5 max-w-[210px] rounded-[12px] bg-overlay px-3 py-2.5 text-sm shadow-md transition-transform duration-150 hover:-translate-y-0.5"
            >
              <span className="block font-semibold text-danger">
                {headline.tag.label}, sayfa {headline.finding.source.page}
              </span>
              <span className="line-clamp-3 leading-snug">{headline.title}</span>
            </Link>
          )}
        </div>
      </div>
      <FocusTimeline focus={focus} now={now} />
    </section>
  );
}

function FocusNumber({
  label,
  value,
  unit,
  brand = false,
}: {
  label: string;
  value: number;
  unit: string;
  brand?: boolean;
}) {
  return (
    <div>
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd
        className={cn(
          "text-[30px] leading-[1.1] font-[450] tracking-[-0.035em] whitespace-nowrap",
          brand && "text-brand",
        )}
      >
        {formatNumber(value)} <span className="text-lg tracking-normal">{unit}</span>
      </dd>
    </div>
  );
}

/** Takvim çizgisi: bugün, teklif günü, sonra şartnamedeki süreler. */
function FocusTimeline({ focus, now }: { focus: FocusTender; now: Date }) {
  const deadline = focus.overview.deadline;
  const events = focus.findings
    .filter((item) => item.category === "timeline" && item.status !== "rejected")
    .map((item) => item.finding as TimelineFinding)
    .filter((event) => event.value_text !== deadline?.value_text)
    .slice(0, deadline === null ? 4 : 3);
  if (deadline === null && events.length === 0) return null;
  const passed =
    deadline?.due_date != null && daysUntil(parseDay(deadline.due_date), now) < 0;

  const steps = [
    { key: "now", label: "Bugün", value: formatDate(now), state: "now" },
    ...(deadline === null
      ? []
      : [{ key: "due", label: deadline.label, value: deadline.value_text, state: passed ? "past" : "due" }]),
    ...events.map((event) => ({
      key: event.id,
      label: event.label,
      value: event.value_text,
      state: "next",
    })),
  ];

  return (
    <ol className="relative mx-5 flex gap-4 border-t border-border pt-5 pb-[18px] max-md:flex-col max-md:gap-2.5">
      <span
        aria-hidden
        className="absolute top-6 right-0 left-1.5 h-[3px] rounded-full hatch opacity-70 max-md:hidden"
      />
      {steps.map((step) => (
        <li
          key={step.key}
          className="relative min-w-0 flex-1 text-sm text-ink-2 max-md:pl-6 md:first:max-w-[110px]"
        >
          <span
            aria-hidden
            className={cn(
              "block size-[11px] rounded-full ring-[2.5px] max-md:absolute max-md:top-1 max-md:left-0.5 md:mb-2.5",
              step.state === "now" && "bg-ink-1 ring-ink-1",
              step.state === "due" &&
                "bg-brand-fill ring-surface-2 outline-[2.5px] outline-offset-[2.5px] outline-brand-fill",
              (step.state === "next" || step.state === "past") && "bg-surface ring-border-strong",
            )}
          />
          <span
            className={cn(
              "line-clamp-2 font-semibold text-ink-1",
              step.state === "due" && "text-brand",
            )}
          >
            {step.label}
          </span>
          <span className="line-clamp-2 break-words" title={step.value}>
            {step.value}
          </span>
        </li>
      ))}
    </ol>
  );
}

/* ─────────────────────── Eleme riski taşıyan maddeler ───────────────────── */

function ExposureCard({
  data,
  unknown,
  onApprove,
  approvingId,
}: {
  data: PanelData;
  unknown: boolean;
  onApprove?: (item: ExposureItem) => void;
  approvingId: string | null;
}) {
  const id = useId();
  const pending = data.exposures.filter((item) => item.status === "pending");
  const settled = data.exposures.filter((item) => item.status !== "pending");
  const shown = [...pending, ...settled].slice(0, 6);
  const empty = data.exposures.length === 0;
  const manyTenders = data.exposureTenders > 1;

  return (
    <section
      aria-labelledby={id}
      className={cn(
        "flex min-w-0 flex-col rounded-lg px-5 py-[18px]",
        empty && !unknown ? "bg-success-weak" : "bg-brand-weak",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="text-lg font-semibold">
          {pending.length > 0 ? "Kararınızı bekliyor" : "Eleme riski"}
        </h2>
        {!empty && (
          <span className="shrink-0 text-sm font-semibold text-brand">
            {formatNumber(data.exposuresTotal)} eleme riski
          </span>
        )}
      </div>
      {empty ? (
        <div className="my-auto py-6">
          <p className="text-lg font-semibold">
            {unknown ? "Eleme riski henüz bilinmiyor" : "Açık eleme riski yok"}
          </p>
          <p className="mt-1 text-ink-2">
            {data.reviewReady === 0
              ? "Analizi biten bir ihale olduğunda maddeler burada görünür."
              : unknown
                ? "Analizi tamamlanan bölümlerde madde çıkmadı; eksik kalan kısımları elle kontrol edin."
                : "İncelenen ihalelerde karşılanmayan gereksinim ya da yüksek riskli madde bulunmuyor."}
          </p>
        </div>
      ) : (
        <>
          {pending.length === 0 && (
            <p className="mt-2 flex items-center gap-2 font-semibold text-success">
              <CircleCheck aria-hidden className="size-[18px] shrink-0" />
              Bu maddelerin hepsine karar verdiniz.
            </p>
          )}
          <ul className="mt-1">
            {shown.map((item) => (
              <li key={item.id} className="mt-2 rounded-[13px] bg-surface px-3.5 py-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Badge tone="danger">
                    <TriangleAlert aria-hidden strokeWidth={2.2} />
                    {item.source === "compliance" ? "Karşılanmıyor" : "Yüksek risk"}
                  </Badge>
                  <SourceRef page={item.page} section={item.section} />
                </div>
                <p className="mt-2 line-clamp-3 leading-[1.38] font-medium break-words">
                  {item.text}
                </p>
                {manyTenders && (
                  <p className="mt-1 truncate text-sm text-ink-2">{item.tenderTitle}</p>
                )}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {item.status === "pending" && onApprove !== undefined && (
                    <Button
                      size="sm"
                      loading={approvingId === item.id}
                      onClick={() => onApprove(item)}
                    >
                      Onayla
                    </Button>
                  )}
                  {item.status !== "pending" && (
                    <Badge tone="success">
                      <Check aria-hidden strokeWidth={2.6} />
                      {item.status === "edited" ? "Düzeltildi" : "Onaylandı"}
                    </Badge>
                  )}
                  <Button size="sm" variant="secondary" asChild>
                    <Link href={reviewHref(item.tenderId, item.id)}>Kaynağını gör</Link>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {data.exposuresTotal > shown.length && (
            <p className="mt-3 text-sm text-ink-2">
              {formatNumber(data.exposuresTotal - shown.length)} madde daha var; ilgili ihalenin
              inceleme ekranından görün.
            </p>
          )}
        </>
      )}
    </section>
  );
}

/* ───────────────────── Öne çıkan ihalenin ayrıntısı ─────────────────────── */

function FocusDetails({ focus }: { focus: FocusTender }) {
  if (focus.findingsPending) {
    return (
      <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3" aria-busy>
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-[250px] rounded-lg" />
        ))}
      </div>
    );
  }
  const compliance = focus.findings
    .filter((item) => item.category === "compliance")
    .sort((a, b) => TONE_ORDER[a.tag.tone] - TONE_ORDER[b.tag.tone]);
  const documents = focus.findings.filter((item) => item.category === "deliverables");

  return (
    <div className="flex flex-col gap-3.5">
      {focus.findingsFailed && (
        <InlineError
          message="Bu ihalenin bazı bulguları yüklenemedi; aşağıdaki sayılar eksik olabilir."
          onRetry={focus.onRetryFindings}
        />
      )}
      <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-[1.15fr_1fr_1.1fr]">
        <Panelet title="Türlere göre kararlar" aside="dolu: karar verildi">
          <DecisionColumns tenderId={focus.id} findings={focus.findings} />
        </Panelet>
        <Panelet title="Uygunluk" aside="beyanınıza göre">
          {compliance.length === 0 ? (
            <p className="text-ink-2">
              Uygunluk sonucu yok.{" "}
              <Link href="/capability" className="font-semibold text-brand hover:underline">
                Yetkinlik profilinizi
              </Link>{" "}
              yazdıktan sonra işlenen belgeler karşılaştırılır.
            </p>
          ) : (
            <ListWithMore href={reviewHref(focus.id)} total={compliance.length} unit="madde">
              {compliance.slice(0, 4).map((item) => (
                <li key={item.id} className="flex items-start gap-2.5 py-2.5 first:pt-0">
                  {item.tag.tone === "success" ? (
                    <CircleCheck aria-hidden className="mt-0.5 size-[18px] shrink-0 text-success" />
                  ) : (
                    <TriangleAlert
                      aria-hidden
                      className={cn(
                        "mt-0.5 size-[18px] shrink-0",
                        item.tag.tone === "danger" ? "text-danger" : "text-warning",
                      )}
                    />
                  )}
                  <div className="min-w-0">
                    <Link
                      href={reviewHref(focus.id, item.id)}
                      className="line-clamp-2 leading-snug font-medium break-words hover:underline"
                    >
                      {item.title}
                    </Link>
                    <p className="line-clamp-2 text-sm text-ink-2">
                      {item.tag.tone === "success"
                        ? item.tag.label
                        : `${item.tag.label}. ${(item.finding as ComplianceFinding).rationale}`}
                    </p>
                  </div>
                </li>
              ))}
            </ListWithMore>
          )}
        </Panelet>
        <Panelet
          title="Zarfa girecek belgeler"
          aside={documents.length === 0 ? undefined : `${formatNumber(documents.length)} belge`}
          className="md:max-xl:col-span-2"
        >
          {documents.length === 0 ? (
            <p className="text-ink-2">Şartnameden istenen belge çıkarılmadı.</p>
          ) : (
            <ListWithMore href={reviewHref(focus.id)} total={documents.length} unit="belge">
              {documents.slice(0, 6).map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-2 first:pt-0">
                  <Link
                    href={reviewHref(focus.id, item.id)}
                    className="line-clamp-2 min-w-0 flex-1 leading-snug break-words hover:underline"
                  >
                    {item.title}
                  </Link>
                  <Badge tone={item.mandatory ? "brand" : "neutral"}>
                    {item.mandatory ? "Zorunlu" : "Koşullu"}
                  </Badge>
                </li>
              ))}
            </ListWithMore>
          )}
        </Panelet>
      </div>
    </div>
  );
}

const TONE_ORDER = { danger: 0, warning: 1, info: 2, neutral: 2, success: 3 } as const;
const LIST_LIMIT = { madde: 4, belge: 6 } as const;

function ListWithMore({
  href,
  total,
  unit,
  children,
}: {
  href: string;
  total: number;
  unit: keyof typeof LIST_LIMIT;
  children: ReactNode;
}) {
  const rest = total - LIST_LIMIT[unit];
  return (
    <>
      <ul className="divide-y divide-border">{children}</ul>
      {rest > 0 && (
        <Link
          href={href}
          className="mt-2.5 inline-block text-sm font-semibold text-brand hover:underline"
        >
          {formatNumber(rest)} {unit} daha
        </Link>
      )}
    </>
  );
}

const COLUMN_LIMIT = 8;

/** Her blok bir bulgu (sekizden çoksa orana ölçekli): dolu karar verildi, taralı bekliyor. */
function DecisionColumns({ tenderId, findings }: { tenderId: string; findings: FindingItem[] }) {
  const groups = CATEGORIES.map((category) => {
    const items = findings.filter((item) => item.category === category);
    return {
      category,
      total: items.length,
      decided: items.filter((item) => item.status !== "pending").length,
    };
  });
  const max = Math.max(1, ...groups.map((group) => group.total));
  const unit = Math.max(1, max / COLUMN_LIMIT);

  return (
    <ul className="grid grid-cols-5 gap-2.5">
      {groups.map((group) => {
        const blocks = group.total === 0 ? 0 : Math.max(1, Math.round(group.total / unit));
        const filled =
          group.decided === 0
            ? 0
            : group.decided === group.total
              ? blocks
              : Math.min(blocks - 1, Math.max(1, Math.round(group.decided / unit)));
        return (
          <li key={group.category}>
            <Link
              href={`/tenders/${tenderId}/review?tur=${group.category}`}
              className="group flex flex-col rounded-sm"
            >
              <span aria-hidden className="flex h-[126px] flex-col justify-end gap-[3px]">
                {Array.from({ length: blocks }, (_, index) => (
                  <span
                    key={index}
                    className={cn(
                      "h-[13px] shrink-0 rounded-[3px]",
                      index >= blocks - filled ? "bg-brand-fill" : "hatch",
                    )}
                  />
                ))}
              </span>
              <span className="mt-1.5 text-[15px] leading-tight font-semibold">
                {formatNumber(group.total)}
              </span>
              <span className="truncate text-xs text-ink-2 group-hover:text-ink-1">
                {CATEGORY_LABELS[group.category]}
              </span>
              <span className="sr-only">, {formatNumber(group.decided)} karar verildi</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/* ───────────────────────────── Takvim ───────────────────────────────────── */

function DeadlineCard({ deadlines, now }: { deadlines: DeadlineItem[]; now: Date }) {
  return (
    <Panelet title="Son teklif takvimi" aside="şartnameden çıkarılan tarihler">
      {deadlines.length === 0 ? (
        <p className="text-ink-2">
          İncelemeye hazır ihalelerde tarih içeren bir madde bulunamadı.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {deadlines.slice(0, 6).map((item) => {
            const days = item.date === null ? null : daysUntil(item.date, now);
            return (
              <li key={item.id}>
                <Link
                  href={reviewHref(item.tenderId, item.id)}
                  className="flex items-center gap-4 rounded-md py-2.5 transition-colors hover:bg-hover"
                >
                  <span
                    aria-hidden
                    className="grid h-11 w-14 shrink-0 place-items-center rounded-md bg-surface-2"
                  >
                    {item.date === null ? (
                      <CalendarDays className="size-[18px] text-ink-2" strokeWidth={1.7} />
                    ) : (
                      <span className="text-center leading-none">
                        <span className="block text-lg leading-none font-semibold">
                          {item.date.getDate()}
                        </span>
                        <span className="text-2xs leading-none text-ink-2">
                          {formatDayMonth(item.date).split(" ")[1]?.slice(0, 3)}
                        </span>
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{item.label}</span>
                    <span className="block truncate text-sm text-ink-2">
                      {item.valueText}, {item.tenderTitle}
                    </span>
                  </span>
                  <SourceRef
                    page={item.page}
                    section={item.section}
                    className="shrink-0 max-md:hidden"
                  />
                  {item.date !== null && days !== null && (
                    <Badge
                      tone={days < 0 || days > 10 ? "neutral" : days <= 3 ? "danger" : "warning"}
                    >
                      {formatDeadline(item.date, now)}
                    </Badge>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panelet>
  );
}

function PanelSkeleton() {
  return (
    <div className="flex flex-col gap-3.5" aria-busy>
      <Skeleton className="h-[84px] rounded-lg" />
      <div className="grid gap-3.5 xl:grid-cols-[minmax(0,1fr)_372px]">
        <Skeleton className="h-[430px] rounded-lg" />
        <Skeleton className="h-[430px] rounded-lg" />
      </div>
    </div>
  );
}
