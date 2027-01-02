"use client";

import { Check, FileQuestion, ListChecks, Pencil, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { SourceRef } from "@/components/evidence";
import { FilterChip, ToggleChip, type FilterOption } from "@/components/filters";
import { FilterEmptyState, FindingListSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  CATEGORY_LABELS,
  REVIEW_STATUS,
  type FindingCategory,
  type FindingItem,
} from "@/lib/findings";
import { CATEGORIES } from "@/lib/use-tender-findings";
import { cn } from "@/lib/utils";

export type QueueCategory = FindingCategory | "all";

export type QueueFilters = {
  category: QueueCategory;
  kind: string;
  review: string;
  mandatory: boolean;
};

export const NO_FILTERS = { kind: "all", review: "all", mandatory: false } as const;

/** Bulgu durumu: karar verildiyse sonucu, verilmediyse sınıfı. */
export function FindingBadge({ item }: { item: FindingItem }) {
  if (item.status === "pending") return <Badge tone={item.tag.tone}>{item.tag.label}</Badge>;
  const { label, tone } = REVIEW_STATUS[item.status];
  const Icon = { approved: Check, edited: Pencil, rejected: X }[item.status];
  return (
    <Badge tone={tone}>
      <Icon aria-hidden strokeWidth={2.4} />
      {label}
    </Badge>
  );
}

/** İnceleme kuyruğu: tür sekmeleri, süzgeçler, toplu karar ve bulgu listesi. */
export function FindingQueue({
  items,
  rows,
  filters,
  onFiltersChange,
  kindOptions,
  selectedId,
  onSelect,
  checked,
  onCheckedChange,
  onBulk,
  bulkPending,
  pending,
  emptyText,
  failed = [],
  notice,
  className,
}: {
  items: FindingItem[];
  /** Süzgeçten geçenler, ekrandaki sırasıyla. */
  rows: FindingItem[];
  filters: QueueFilters;
  onFiltersChange: (filters: QueueFilters) => void;
  kindOptions: FilterOption[];
  selectedId: string | null;
  onSelect: (item: FindingItem) => void;
  /** `null`: toplu seçim kapalı. */
  checked: Set<string> | null;
  /** İzleyici rolünde verilmez; toplu seçim çizilmez. */
  onCheckedChange?: (checked: Set<string> | null) => void;
  onBulk: (action: "approve" | "reject") => void;
  bulkPending: boolean;
  pending: boolean;
  emptyText: string;
  /** Yüklenemeyen türler: bunlarda "0" ya da "bulgu yok" demek yanlış güven verir. */
  failed?: readonly FindingCategory[];
  notice?: ReactNode;
  className?: string;
}) {
  const selectedRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const row = selectedRef.current;
    const list = row?.parentElement;
    if (row == null || list == null) return;
    // Yalnız liste kayar; telefonda liste kaymadığı için bu adım etkisizdir.
    const above = row.offsetTop - list.offsetTop - 8;
    const below = above + row.offsetHeight + 16 - list.clientHeight;
    if (above < list.scrollTop) list.scrollTop = above;
    else if (below > list.scrollTop) list.scrollTop = below;
  }, [selectedId]);

  const { category } = filters;
  const dirty = filters.kind !== "all" || filters.review !== "all" || filters.mandatory;
  const inCategory = items.filter((item) => category === "all" || item.category === category);
  const hasMandatory = inCategory.some((item) => item.mandatory);
  const reset = () => onFiltersChange({ category, ...NO_FILTERS });
  const unknown = (key: QueueCategory) => (key === "all" ? failed.length > 0 : failed.includes(key));
  const unavailable = unknown(category);
  const count = (key: QueueCategory) =>
    key === "all" ? items.length : items.filter((item) => item.category === key).length;

  function toggle(id: string) {
    const next = new Set(checked);
    if (!next.delete(id)) next.add(id);
    onCheckedChange?.(next);
  }

  return (
    <section aria-label="Bulgu kuyruğu" className={cn("flex min-h-0 flex-col", className)}>
      <div className="shrink-0 px-3 pt-3 pb-2">
        <SegmentedControl
          label="Bulgu türü"
          value={category}
          onValueChange={(next) => onFiltersChange({ category: next, ...NO_FILTERS })}
          listClassName="flex-wrap gap-0.5"
          optionClassName="gap-1 group-data-[variant=segment]/tabs-list:h-[30px] group-data-[variant=segment]/tabs-list:px-2.5"
          options={(["all", ...CATEGORIES] as const).map((key) => ({
            value: key,
            label: (
              <>
                {key === "all" ? "Tümü" : CATEGORY_LABELS[key]}
                <span className="opacity-75">{pending || unknown(key) ? "" : count(key)}</span>
              </>
            ),
          }))}
        />
        {inCategory.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <FilterChip
              label="Her durum"
              value={filters.review}
              options={Object.entries(REVIEW_STATUS).map(([value, { label }]) => ({ value, label }))}
              onChange={(review) => onFiltersChange({ ...filters, review })}
            />
            {category !== "all" && (
              <FilterChip
                label={category === "risks" ? "Her önem" : "Her tür"}
                value={filters.kind}
                options={kindOptions}
                onChange={(kind) => onFiltersChange({ ...filters, kind })}
              />
            )}
            {hasMandatory && (
              <ToggleChip
                label="Yalnız zorunlu"
                pressed={filters.mandatory}
                onPressedChange={(mandatory) => onFiltersChange({ ...filters, mandatory })}
              />
            )}
            {onCheckedChange !== undefined && checked === null && rows.length > 1 && (
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto px-2"
                onClick={() => onCheckedChange(new Set())}
              >
                <ListChecks aria-hidden />
                Toplu seç
              </Button>
            )}
          </div>
        )}
        {checked !== null && (
          <div
            role="group"
            aria-label="Toplu karar"
            className="mt-2 rounded-[13px] bg-surface-2 px-3 py-2.5"
          >
            <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium">
              <Checkbox
                checked={
                  checked.size === 0 ? false : checked.size === rows.length ? true : "indeterminate"
                }
                onCheckedChange={(value) =>
                  onCheckedChange?.(
                    value === true ? new Set(rows.map((item) => item.id)) : new Set(),
                  )
                }
              />
              <span aria-live="polite">
                {checked.size === 0
                  ? `Görünen ${rows.length} bulguyu seç`
                  : `${checked.size} bulgu seçili`}
              </span>
            </label>
            <div className="mt-2 flex gap-1.5">
              <Button
                variant="brand"
                size="sm"
                disabled={checked.size === 0 || bulkPending}
                onClick={() => onBulk("approve")}
              >
                Seçilenleri onayla
              </Button>
              <Button
                variant="raised"
                size="sm"
                disabled={checked.size === 0 || bulkPending}
                onClick={() => onBulk("reject")}
              >
                Reddet
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto px-2"
                onClick={() => onCheckedChange?.(null)}
              >
                Kapat
              </Button>
            </div>
          </div>
        )}
        {notice}
      </div>

      {pending ? (
        <div className="px-3">
          <FindingListSkeleton />
        </div>
      ) : inCategory.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <FileQuestion aria-hidden className="mx-auto size-6 text-ink-3" strokeWidth={1.6} />
          <p className="mt-3 font-semibold">
            {unavailable
              ? "Bulgular yüklenemedi"
              : category === "all"
                ? "Bulgu çıkarılmadı"
                : `${CATEGORY_LABELS[category]} bulgusu çıkarılmadı`}
          </p>
          <p className="mt-1 text-sm text-ink-2">
            {unavailable
              ? "Bu listede bulgu olup olmadığı bilinmiyor. Yeniden deneyince burada görünür."
              : emptyText}
          </p>
        </div>
      ) : rows.length === 0 ? (
        <div className="px-3">
          <FilterEmptyState onReset={reset} />
        </div>
      ) : (
        <ul className="relative min-h-0 flex-1 scroll-slim overflow-y-auto px-2.5 pt-0.5 pb-5">
          {rows.map((item) => {
            const selected = item.id === selectedId;
            return (
              <li
                key={item.id}
                ref={selected ? selectedRef : undefined}
                className={cn(
                  "mb-[3px] flex items-start rounded-[13px] transition-colors",
                  selected
                    ? "shadow-[inset_0_0_0_1.6px_var(--brand),0_12px_26px_-20px_var(--brand)]"
                    : "hover:bg-hover",
                )}
              >
                {checked !== null && (
                  <label className="cursor-pointer py-3.5 pl-3">
                    <Checkbox
                      checked={checked.has(item.id)}
                      onCheckedChange={() => toggle(item.id)}
                      aria-label={`Seç: ${item.title}`}
                    />
                  </label>
                )}
                <button
                  type="button"
                  aria-current={selected ? "true" : undefined}
                  onClick={() => onSelect(item)}
                  className="min-w-0 flex-1 rounded-[13px] px-[13px] py-3 text-left"
                >
                  <span
                    className={cn(
                      "line-clamp-3 leading-[1.36] font-medium break-words",
                      item.status !== "pending" && "text-ink-2",
                      item.status === "rejected" && "line-through",
                    )}
                  >
                    {item.title}
                  </span>
                  <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <FindingBadge item={item} />
                    <SourceRef
                      page={item.finding.source.page}
                      section={item.finding.source.section}
                      className="[&>svg]:hidden"
                    />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!pending && rows.length > 0 && (
        <p className="shrink-0 border-t border-border px-4 py-2 text-sm text-ink-2">
          {rows.length === items.length
            ? `${items.length} bulgu`
            : `${items.length} bulgudan ${rows.length} tanesi`}
          {dirty && (
            <button
              type="button"
              onClick={reset}
              className="ml-2 font-semibold text-brand hover:underline"
            >
              Süzgeci temizle
            </button>
          )}
          <span className="float-right max-lg:hidden">
            <kbd className="font-sans font-semibold">j</kbd> sonraki,{" "}
            <kbd className="font-sans font-semibold">k</kbd> önceki
          </span>
        </p>
      )}
    </section>
  );
}
