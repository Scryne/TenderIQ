import { AlertTriangle, Check, RotateCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PIPELINE_STEPS } from "@/lib/tenders";
import { cn } from "@/lib/utils";

/** İşleme hattı: biten adım dolu, süren adım halkalı, bekleyen taralı. */
export function PipelineProgress({
  status,
  errorMessage,
  attempts,
  onRetry,
  retrying = false,
  className,
}: {
  status: string;
  errorMessage?: string | null;
  attempts?: number;
  /** Başarısız işi yeniden kuyruğa atar (`POST /jobs/{id}/retry`). */
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
}) {
  if (status === "failed") {
    return (
      <div
        role="alert"
        className={cn(
          "flex flex-wrap items-start gap-3 rounded-[13px] bg-danger-weak px-4 py-3",
          className,
        )}
      >
        <AlertTriangle
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-danger"
          strokeWidth={1.75}
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">İşleme tamamlanamadı</p>
          <p className="mt-0.5 text-ink-2 break-words">
            {errorMessage != null && errorMessage !== ""
              ? errorMessage
              : "Dosya okunamadı. Şifresiz ve bozulmamış bir kopyayla yeniden yükleyin."}
          </p>
          {attempts != null && attempts > 1 && (
            <p className="mt-1 text-sm text-ink-2">{attempts} deneme yapıldı</p>
          )}
        </div>
        {onRetry !== undefined && (
          <Button variant="raised" size="sm" loading={retrying} onClick={onRetry}>
            <RotateCw strokeWidth={1.75} />
            Yeniden dene
          </Button>
        )}
      </div>
    );
  }

  const activeIndex = PIPELINE_STEPS.findIndex((step) => step.key === status);
  const done = status === "review_ready";
  const active = done ? PIPELINE_STEPS.length - 1 : activeIndex;

  return (
    <div className={cn("min-w-0 max-w-xl", className)}>
      <ol className="flex items-center gap-0">
        {PIPELINE_STEPS.map((step, index) => {
          const isDone = index < active || done;
          const isActive = index === active && !done;
          return (
            <li key={step.key} className="flex min-w-0 flex-1 items-center last:flex-none">
              <span className="flex shrink-0 flex-col items-center gap-1.5">
                <span
                  aria-hidden
                  className={cn(
                    "grid size-5 place-items-center rounded-full border transition-colors",
                    isDone && "border-brand-fill bg-brand-fill text-white",
                    isActive && "animate-live border-brand bg-surface",
                    !isDone && !isActive && "border-border-strong bg-surface",
                  )}
                >
                  {isDone ? (
                    <Check className="size-3" strokeWidth={3} />
                  ) : (
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        isActive ? "bg-brand-fill" : "bg-border-strong",
                      )}
                    />
                  )}
                </span>
                <span
                  className={cn(
                    "hidden text-xs whitespace-nowrap sm:block",
                    isDone || isActive ? "font-semibold text-ink-1" : "text-ink-2",
                  )}
                >
                  {step.label}
                </span>
              </span>
              {index < PIPELINE_STEPS.length - 1 && (
                <span
                  aria-hidden
                  className={cn(
                    "mx-1.5 h-[3px] min-w-3 flex-1 rounded-full sm:mb-[23px]",
                    isDone ? "bg-brand-fill" : "hatch",
                  )}
                />
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-sm text-ink-2">
        {done ? PIPELINE_STEPS[PIPELINE_STEPS.length - 1].detail : PIPELINE_STEPS[active]?.detail}
      </p>
    </div>
  );
}
