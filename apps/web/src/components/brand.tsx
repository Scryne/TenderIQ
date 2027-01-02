import { cn } from "@/lib/utils";

/** Marka işareti: ihale zarfının mührü. Aynı çizim `app/icon.svg` içindedir. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 30 30" aria-hidden className={cn("size-[30px] shrink-0", className)}>
      <path
        className="fill-brand-fill"
        d="M15 1.5l3.3 2.1 3.9-.3 1.7 3.5 3.5 1.7-.3 3.9L29 15.5l-2 3.2.3 3.8-3.5 1.7-1.7 3.5-3.9-.3L15 29.5l-3.2-2.1-3.9.3-1.7-3.5-3.5-1.7.3-3.8L1 15.5l2-3.1-.3-3.9 3.5-1.7 1.7-3.5 3.9.3z"
      />
      <path d="M9.5 11h11M15 11v9.5" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 text-[17px] font-bold tracking-[-0.02em] text-ink-1", className)}>
      <BrandMark />
      TenderIQ
    </span>
  );
}
