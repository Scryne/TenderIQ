import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type MetricTone = "ink" | "success" | "warning" | "danger" | "info";

const QUALIFIER: Record<MetricTone, string> = {
  ink: "text-ink-2",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  info: "text-info",
};

const BAR: Record<MetricTone, string> = {
  ink: "bg-brand-fill",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger-fill",
  info: "bg-info",
};

/** Büyük sayı, birimi ve onu karara bağlayan tek satır; sağında isteğe bağlı küçük çizim. */
export function Figure({
  label,
  value,
  unit,
  qualifier,
  tone = "ink",
  children,
  className,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  qualifier?: string;
  tone?: MetricTone;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 items-end justify-between gap-3", className)}>
      <dl className="min-w-0">
        <dt className="text-sm text-ink-2">{label}</dt>
        <dd className="figure">
          {value}
          {unit !== undefined && (
            <span className="ml-1.5 text-xl tracking-normal text-ink-3">{unit}</span>
          )}
        </dd>
        {qualifier !== undefined && (
          <dd className={cn("text-sm", QUALIFIER[tone])}>{qualifier}</dd>
        )}
      </dl>
      {children}
    </div>
  );
}

const DOT_LIMIT = 28;

/** Nokta matrisi: her nokta bir kayıt. 28'den çok kayıtta orana ölçeklenir. */
export function DotMatrix({
  filled,
  total,
  tone = "brand",
  className,
}: {
  filled: number;
  total: number;
  tone?: "brand" | "danger";
  className?: string;
}) {
  const count = Math.min(total, DOT_LIMIT);
  const on =
    total <= DOT_LIMIT || filled === 0
      ? filled
      : Math.max(1, Math.round((filled / total) * count));
  return (
    <span aria-hidden className={cn("grid shrink-0 grid-cols-[repeat(7,6px)] gap-[3px]", className)}>
      {Array.from({ length: count }, (_, index) => (
        <span
          key={index}
          className={cn(
            "size-1.5 rounded-full",
            index < on ? (tone === "danger" ? "bg-danger-fill" : "bg-brand-fill") : "bg-border",
          )}
        />
      ))}
    </span>
  );
}

/** Parçalı çubuk: dolu parça kullanılan, taralı parça kalan. Sayı yanında yazılır. */
export function SegmentBar({
  value,
  max,
  segments = 24,
  className,
}: {
  value: number;
  max: number;
  segments?: number;
  className?: string;
}) {
  const count = Math.max(1, Math.min(segments, Math.ceil(max)));
  const ratio = max <= 0 ? 0 : Math.min(1, value / max);
  const on = value > 0 ? Math.max(1, Math.round(ratio * count)) : 0;
  return (
    <span aria-hidden className={cn("flex h-4 gap-0.5", className)}>
      {Array.from({ length: count }, (_, index) => (
        <span
          key={index}
          className={cn(
            "min-w-px flex-1 rounded-[2px]",
            index < on ? (ratio >= 1 ? "bg-danger-fill" : "bg-brand-fill") : "hatch",
          )}
        />
      ))}
    </span>
  );
}

/**
 * Kota ölçeri — `/usage` ve panelde. Kart değil satır bileşenidir; birden çok
 * kotayı alt alta hizalar. Eşiğe göre ton değiştirir (%80 uyarı, %100 tehlike).
 */
export function Meter({
  label,
  used,
  limit,
  formatValue,
  unlimitedLabel = "Sınırsız",
  showThresholdNote = true,
  noteFull,
  noteNear,
  className,
}: {
  label: string;
  used: number;
  /** `null` = sınırsız; çubuk çizilmez, sayı yazılır. */
  limit: number | null;
  formatValue: (value: number) => string;
  unlimitedLabel?: string;
  /**
   * Eşik uyarısı metnini yazar. Birden çok ölçer alt alta dizildiğinde aynı
   * cümlenin tekrarlanması gürültü olduğu için ikinci ve sonrakiler için
   * kapatılır; çubuk rengi uyarıyı zaten taşır.
   */
  showThresholdNote?: boolean;
  /** Kota dolduğunda yazılan cümle. Çıkış yolu boyuta göre değişir. */
  noteFull?: string;
  /** Eşiğe yaklaşıldığında yazılan cümle. */
  noteNear?: string;
  className?: string;
}) {
  const ratio = limit === null || limit === 0 ? 0 : used / limit;
  const percent = Math.min(100, Math.round(ratio * 100));
  const tone: MetricTone = ratio >= 1 ? "danger" : ratio >= 0.8 ? "warning" : "ink";

  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate text-sm font-medium text-ink-2">{label}</span>
        <span className="shrink-0 text-sm text-ink-1">
          {formatValue(used)}
          <span className="text-ink-3">
            {" / "}
            {limit === null ? unlimitedLabel : formatValue(limit)}
          </span>
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={limit === null ? undefined : percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${label} kullanımı`}
        className="mt-2 h-2 overflow-hidden rounded-[3px] hatch"
      >
        {limit !== null && (
          <div
            className={cn("h-full rounded-[3px] transition-[width] duration-300", BAR[tone])}
            style={{ width: `${percent}%` }}
          />
        )}
      </div>
      {tone !== "ink" && showThresholdNote && (
        <p className={cn("mt-1.5 text-sm", QUALIFIER[tone])}>
          {ratio >= 1
            ? (noteFull ?? "Kota doldu. Yeni doküman yüklemek için planı yükseltin.")
            : (noteNear ?? "Kotanın %80'i kullanıldı.")}
        </p>
      )}
    </div>
  );
}

/**
 * Bütçe ölçeri. Ayrılan tutar harcanmış da değildir kalan da: süren analiz için
 * bekletilir, yeni iş ondan açılamaz. Bu yüzden ayrı parça ve ayrı dokuyla çizilir.
 */

/** Taralı ikincil segment: 45°, 1,5px çizgi, 5px aralık; çizgi rengi `currentColor`. */
const HATCH_IMAGE = "repeating-linear-gradient(45deg, currentColor 0 1.5px, transparent 1.5px 5px)";

const HATCH: Record<MetricTone, string> = {
  ink: "text-brand bg-brand/15",
  success: "text-success bg-success/12",
  warning: "text-warning bg-warning/12",
  danger: "text-danger bg-danger/12",
  info: "text-info bg-info/12",
};

export function BudgetMeter({
  label,
  spent,
  reserved,
  limit,
  remaining,
  tone = "ink",
  formatValue,
  splitValue,
  unlimitedLabel = "Sınırsız",
  className,
}: {
  label: string;
  spent: number;
  /** Süren işler için AYRILMIŞ tutar — harcanmış DEĞİL. */
  reserved: number;
  /** `null` = sınırsız kademe; çubuk çizilmez. */
  limit: number | null;
  /** `tavan − harcanan − ayrılan`; sınırsız kademede `null`. */
  remaining: number | null;
  tone?: Extract<MetricTone, "ink" | "warning" | "danger">;
  formatValue: (value: number) => string;
  /** Ana sayıyı birim/rakam olarak ayırır. */
  splitValue: (value: number) => { symbol: string; amount: string };
  unlimitedLabel?: string;
  className?: string;
}) {
  const hero = splitValue(spent);
  const scale = limit === null || limit <= 0 ? 0 : 100 / limit;
  const spentPercent = Math.min(100, spent * scale);
  const reservedPercent = Math.min(100 - spentPercent, reserved * scale);
  const usedPercent = Math.round(spentPercent + reservedPercent);

  return (
    <div className={cn("min-w-0", className)}>
      <span className="text-sm text-ink-2">{label}</span>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="flex items-baseline gap-1">
          <span className="text-base font-medium text-ink-3">{hero.symbol}</span>
          <span className="figure">
            {hero.amount}
          </span>
        </span>
        <span className="text-sm text-ink-2">harcandı</span>
        <span className="text-sm text-ink-2">
          {limit === null ? unlimitedLabel : `/ ${formatValue(limit)}`}
        </span>
      </p>

      {limit !== null && (
        <div
          role="progressbar"
          aria-valuenow={usedPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={label}
          aria-valuetext={`${formatValue(spent)} harcandı, ${formatValue(reserved)} ayrıldı, tavan ${formatValue(limit)}`}
          className="mt-3 flex h-3 overflow-hidden rounded-[4px] bg-surface-3"
        >
          <span className={cn("h-full", BAR[tone])} style={{ width: `${spentPercent}%` }} />
          <span
            className={cn("h-full", HATCH[tone])}
            style={{ width: `${reservedPercent}%`, backgroundImage: HATCH_IMAGE }}
          />
        </div>
      )}
      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        <LegendItem swatch={<span className={cn("block h-2 w-3 rounded-[2px]", BAR[tone])} />} term="Harcanan">
          {formatValue(spent)}
        </LegendItem>
        {reserved > 0 && (
          <LegendItem
            swatch={
              <span
                className={cn("block h-2 w-3 rounded-[2px]", HATCH[tone])}
                style={{ backgroundImage: HATCH_IMAGE }}
              />
            }
            term="Ayrılan"
          >
            {formatValue(reserved)}
          </LegendItem>
        )}
        <LegendItem
          swatch={
            <span className="block h-2 w-3 rounded-[2px] border border-border-strong bg-surface-2" />
          }
          term="Kalan"
        >
          {remaining === null ? unlimitedLabel : formatValue(remaining)}
        </LegendItem>
      </dl>
    </div>
  );
}

function LegendItem({
  swatch,
  term,
  children,
}: {
  swatch: ReactNode;
  term: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span aria-hidden className="flex shrink-0">
        {swatch}
      </span>
      <dt className="text-ink-2">{term}</dt>
      <dd className="text-ink-1 tabular-nums">{children}</dd>
    </div>
  );
}
