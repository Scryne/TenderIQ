"use client";

import type * as React from "react";

import { tabsListVariants, tabsTriggerClassName } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/**
 * Süzgeç hapları: aynı veriyi farklı gösterir.
 *
 * `Tabs` değildir: panel açmadığı için sekme rolü, var olmayan bir panele işaret
 * eden `aria-controls` üretirdi. Burada `aria-pressed` taşıyan düğme grubudur;
 * görünüm `tabs.tsx`ten gelir, kopyalanmaz.
 */
export type SegmentedOption<T extends string> = {
  value: T;
  /** Görünen etiket; sayaç gibi ek içerik de olabilir. */
  label: React.ReactNode;
};

export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  label,
  className,
  listClassName,
  optionClassName,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  /** Grubun erişilebilir adı — ekran okuyucu neyi filtrelediğini söylemeli. */
  label: string;
  className?: string;
  listClassName?: string;
  /** Her düğmeye eklenen sınıflar (ör. eşit genişlikte dağıtmak için). */
  optionClassName?: string;
}) {
  return (
    <div className={cn("flex min-w-0 max-w-full flex-col", className)}>
      <div
        role="group"
        aria-label={label}
        // `data-variant` + `group/tabs-list`: tetikleyici sınıfları bu grup
        // seçicisine bakıyor (bkz. `tabsTriggerClassName`).
        data-variant="segment"
        data-slot="segmented-control"
        className={cn(tabsListVariants({ variant: "segment" }), listClassName)}
      >
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              data-state={active ? "active" : "inactive"}
              data-slot="tabs-trigger"
              onClick={() => onValueChange(option.value)}
              className={cn(tabsTriggerClassName, optionClassName)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
