import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type * as React from "react";

import { cn } from "@/lib/utils";

/** Hap etiket, 22px. Renk tek başına anlam taşımaz; metin her zaman yazılır. */
const badgeVariants = cva(
  [
    "inline-flex h-[22px] w-fit shrink-0 select-none items-center gap-1.5",
    "rounded-full px-2.5 text-xs font-semibold whitespace-nowrap",
    "[&>svg]:pointer-events-none [&>svg]:size-[13px]",
  ].join(" "),
  {
    variants: {
      tone: {
        neutral: "bg-surface-2 text-ink-2",
        success: "bg-success-weak text-success",
        warning: "bg-warning-weak text-warning",
        danger: "bg-danger-weak text-danger",
        info: "bg-info-weak text-info",
        /** Makine çıkarımı değil, insan kararı: mürekkep dolu rozet. */
        ink: "bg-accent text-ink-on-accent",
        brand: "bg-brand-weak text-brand",
        outline: "border border-border text-ink-2",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

type BadgeProps = React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & {
    asChild?: boolean;
    /** 6px durum noktası — yalnız *durum* rozetlerinde, etiketlerde değil. */
    dot?: boolean;
  };

function Badge({
  className,
  tone,
  dot = false,
  asChild = false,
  children,
  ...props
}: BadgeProps) {
  const Comp = asChild ? Slot.Root : "span";
  return (
    <Comp data-slot="badge" className={cn(badgeVariants({ tone }), className)} {...props}>
      {dot && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />}
      {children}
    </Comp>
  );
}

export { Badge, badgeVariants };
