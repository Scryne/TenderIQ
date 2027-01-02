"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Document, Thumbnail } from "react-pdf";

import { PdfSheet, type PdfMark } from "@/components/pdf/pdf-sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const MAX_WIDTH = 860;
const THUMBS = 7;

/** Görünen küçük resim aralığı: geçerli sayfa ortada, toplam en çok yedi. */
function thumbWindow(page: number, total: number): number[] {
  const count = Math.min(THUMBS, total);
  const start = Math.max(1, Math.min(page - Math.floor(count / 2), total - count + 1));
  return Array.from({ length: count }, (_, index) => start + index);
}

/**
 * Şartname önizlemesi. Yüzlerce sayfalık dosyada yalnız geçerli sayfa çizilir;
 * sayfadaki bütün bulgular işaretlidir, seçili olan bordo.
 */
export function PdfViewer({
  file,
  page,
  onPageChange,
  marks,
  selectedId,
  focusKey,
  onMarkClick,
}: {
  file: Blob;
  page: number;
  onPageChange: (page: number) => void;
  marks: PdfMark[];
  selectedId: string | null;
  focusKey: string | null;
  onMarkClick: (id: string) => void;
}) {
  const deskRef = useRef<HTMLDivElement>(null);
  const [deskWidth, setDeskWidth] = useState<number | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);

  useEffect(() => {
    const desk = deskRef.current;
    if (desk === null) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setDeskWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(desk);
    return () => observer.disconnect();
  }, []);

  // Elle çevrilen sayfa baştan başlar; bulgu seçimi kendi yerine kaydırır.
  function turnTo(next: number) {
    onPageChange(next);
    deskRef.current?.scrollTo({ top: 0 });
  }

  const skeleton = <Skeleton className="mx-auto aspect-[595/842] w-full max-w-[860px]" />;
  const current = pageCount === null ? page : Math.min(page, pageCount);

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="absolute top-2.5 right-3.5 z-10 flex items-center gap-0.5 rounded-full bg-overlay p-0.5 shadow-md">
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Önceki sayfa"
          disabled={current <= 1}
          onClick={() => turnTo(current - 1)}
        >
          <ChevronLeft />
        </Button>
        <span aria-live="polite" className="min-w-12 text-center text-sm font-semibold">
          <span className="sr-only">Sayfa </span>
          {current} / {pageCount ?? "…"}
        </span>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Sonraki sayfa"
          disabled={pageCount === null || current >= pageCount}
          onClick={() => turnTo(current + 1)}
        >
          <ChevronRight />
        </Button>
      </div>

      <div
        ref={deskRef}
        data-pdf-desk
        tabIndex={0}
        role="region"
        aria-label="Şartname sayfası"
        className="min-h-0 flex-1 scroll-slim overflow-auto px-3 pt-14 pb-24 -outline-offset-2 sm:px-6"
      >
        <Document
          file={file}
          onLoadSuccess={(pdf) => setPageCount(pdf.numPages)}
          loading={skeleton}
          error={
            <p role="alert" className="mx-auto max-w-sm rounded-md bg-surface p-4 text-center">
              PDF görüntülenemedi. Dosya bozuk ya da şifreli olabilir.
            </p>
          }
        >
          {deskWidth !== null && (
            <PdfSheet
              pageNumber={current}
              width={Math.min(deskWidth, MAX_WIDTH)}
              marks={marks}
              selectedId={selectedId}
              focusKey={focusKey}
              onMarkClick={onMarkClick}
              className="mx-auto shadow-md"
            />
          )}
          {pageCount !== null && pageCount > 1 && (
            <nav
              aria-label="Sayfa küçük resimleri"
              className="absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 gap-1.5 rounded-[14px] bg-overlay p-1.5 shadow-md sm:flex"
            >
              {thumbWindow(current, pageCount).map((number) => (
                <div
                  key={number}
                  className={cn(
                    "relative h-[50px] w-[38px] overflow-hidden rounded-[6px] bg-white ring-1 ring-border",
                    number === current && "ring-2 ring-brand",
                  )}
                >
                  <div inert>
                    <Thumbnail pageNumber={number} width={38} loading="" />
                  </div>
                  <span
                    aria-hidden
                    className="absolute right-0.5 bottom-0.5 rounded-[3px] bg-paper px-1 text-[11px] leading-[15px] font-bold text-paper-ink"
                  >
                    {number}
                  </span>
                  <button
                    type="button"
                    aria-label={`Sayfa ${number}`}
                    aria-current={number === current ? "true" : undefined}
                    onClick={() => turnTo(number)}
                    className="absolute inset-0 rounded-[6px]"
                  />
                </div>
              ))}
            </nav>
          )}
        </Document>
      </div>
    </div>
  );
}
