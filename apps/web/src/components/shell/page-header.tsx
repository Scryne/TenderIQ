import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Çalışma yüzeyinin üst satırı: başlık, tek cümlelik durum, sağda sayfanın eylemleri. */
export function PageHeader({
  title,
  description,
  meta,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Başlığın hemen yanındaki durum rozeti / kaynak sayacı. */
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3",
        className,
      )}
    >
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="min-w-0 text-2xl font-medium break-words text-ink-1">
            {title}
          </h1>
          {meta}
        </div>
        {description !== undefined && (
          <p className="mt-0.5 max-w-[78ch] text-ink-2">{description}</p>
        )}
      </div>
      {actions !== undefined && (
        <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}

/** Bölüm başlığı. */
export function SectionHeader({
  id,
  title,
  description,
  actions,
  className,
}: {
  /** Sayfa içi çapa — bölüme bağlantı verilebilsin diye (ör. "planlar"). */
  id?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-3 flex flex-wrap items-end justify-between gap-3", className)}>
      <div className="min-w-0">
        {/* Çapa başlığın KENDİSİNDE: `#planlar` bağlantısı bölüm başlığına
            odaklanır, üstündeki boşluğa değil (klavye/ekran okuyucu sırası). */}
        <h2 id={id} className="scroll-mt-6 text-lg font-semibold text-ink-1">
          {title}
        </h2>
        {description !== undefined && (
          <p className="mt-0.5 max-w-[68ch] text-sm text-ink-2">{description}</p>
        )}
      </div>
      {actions !== undefined && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
