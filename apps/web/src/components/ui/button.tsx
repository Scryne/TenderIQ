import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { Slot } from "radix-ui";
import type * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Düğme: hap biçimli, 32 · 38 · 42.
 *
 * `primary` siyah, sayfada tek. `brand` yalnız ürünün asıl işi için (onaylama,
 * incelemeye geçme). `disabled` yalnız opaklık düşürür. Odak halkası global
 * `:focus-visible` kuralından gelir.
 */
const buttonVariants = cva(
  [
    "relative inline-flex shrink-0 select-none items-center justify-center gap-1.5",
    "whitespace-nowrap rounded-full font-semibold",
    "transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97]",
    "disabled:pointer-events-none disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
    "[&_svg:not([class*='size-'])]:size-[17px]",
  ].join(" "),
  {
    variants: {
      variant: {
        primary: "bg-accent text-ink-on-accent hover:bg-accent-hover",
        brand: "bg-brand-fill text-white hover:bg-brand-fill-hover",
        secondary: "bg-surface-2 text-ink-1 hover:bg-surface-3",
        /** Renkli ya da `surface-2` kart üstünde ikincil düğme. */
        raised: "bg-surface text-ink-1 hover:bg-surface-3",
        ghost: "text-ink-2 hover:bg-hover hover:text-ink-1",
        danger: "bg-danger-fill text-white hover:opacity-90",
        "danger-ghost": "text-danger hover:bg-danger-weak",
        link: "text-ink-1 underline decoration-border-strong underline-offset-4 hover:decoration-ink-1",
      },
      size: {
        xs: "h-7 gap-1 px-2.5 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-8 px-3 text-sm [&_svg:not([class*='size-'])]:size-[15px]",
        md: "h-[38px] px-4 text-base",
        lg: "h-[42px] px-5 text-base",
        "icon-xs": "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-8",
        icon: "size-[38px]",
        "icon-lg": "size-[42px]",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /**
     * Yükleniyor: metin yerinde kalır ve buton genişliği DEĞİŞMEZ. Etiket görünmez olur, spinner üstüne biner.
     */
    loading?: boolean;
  };

function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";

  if (asChild) {
    return (
      <Comp
        data-slot="button"
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      >
        {children}
      </Comp>
    );
  }

  return (
    <button
      data-slot="button"
      data-loading={loading ? "" : undefined}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {loading && (
        <Loader2
          aria-hidden
          className="absolute size-4 animate-spin"
          strokeWidth={2}
        />
      )}
      <span
        className={cn(
          "inline-flex items-center gap-1.5",
          loading && "opacity-0",
        )}
      >
        {children}
      </span>
    </button>
  );
}

export { Button, buttonVariants };
