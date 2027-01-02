import type * as React from "react";

import { cn } from "@/lib/utils";

/** Form alanı: 40px, 3:1 kenarlık. Hata metni alanın altında ayrıca yazılır. */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-10 w-full min-w-0 rounded-md border border-border-strong bg-surface px-3 text-base text-ink-1 max-sm:text-[16px]",
        "transition-[border-color,box-shadow] duration-[120ms] ease-out",
        "placeholder:text-ink-3",
        "focus-visible:border-brand focus-visible:ring-[3px] focus-visible:ring-brand/15 focus-visible:outline-none",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "aria-invalid:border-danger aria-invalid:focus-visible:ring-danger/15",
        "file:mr-3 file:h-7 file:rounded-sm file:border-0 file:bg-surface-2 file:px-2.5 file:text-sm file:font-medium file:text-ink-1",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
