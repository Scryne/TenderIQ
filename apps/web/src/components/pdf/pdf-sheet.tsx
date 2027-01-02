"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Page, pdfjs } from "react-pdf";

import { findQuoteBoxes, type Box, type PdfTextItem } from "@/lib/pdf-quote";
import { cn } from "@/lib/utils";

// Worker, react-pdf'in sabitlediği pdfjs sürümünden gelir; farklı sürüm çalışma anında hata verir.
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

/** Sayfada işaretlenecek bulgu. */
export type PdfMark = { id: string; page: number; quote: string; bbox: Box | null; risk: boolean };

/** Kutu satırdan biraz taşar; harf kenarları kırpılmaz (pt). */
const PAD = 1.5;

type Loaded = { page: number; width: number; height: number; items: PdfTextItem[] };

/** Tek PDF sayfası ve üstündeki bulgu işaretleri. `Document` içinde çizilir. */
export function PdfSheet({
  pageNumber,
  width,
  marks,
  selectedId = null,
  focusKey = null,
  onMarkClick,
  className,
}: {
  pageNumber: number;
  width: number;
  marks: PdfMark[];
  selectedId?: string | null;
  /** Değişince seçili işaret görünür alana getirilir. */
  focusKey?: string | null;
  onMarkClick?: (id: string) => void;
  className?: string;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const selectedRef = useRef<HTMLSpanElement>(null);
  const ready = loaded !== null && loaded.page === pageNumber;

  const boxes = useMemo(() => {
    if (loaded === null || loaded.page !== pageNumber) return [];
    return marks
      .filter((mark) => mark.page === pageNumber)
      .map((mark) => {
        const found = findQuoteBoxes(loaded.items, loaded.height, mark.quote, mark.bbox);
        return { mark, lines: found.length > 0 ? found : mark.bbox === null ? [] : [mark.bbox] };
      })
      .sort((a, b) => Number(a.mark.id === selectedId) - Number(b.mark.id === selectedId));
  }, [loaded, marks, pageNumber, selectedId]);

  useEffect(() => {
    if (focusKey === null || !ready) return;
    const mark = selectedRef.current;
    const desk = mark?.closest("[data-pdf-desk]");
    if (mark == null || desk == null) return;
    // Yalnız masa kayar; `scrollIntoView` telefonda sayfanın kendisini de kaydırırdı.
    const offset = mark.getBoundingClientRect().top - desk.getBoundingClientRect().top;
    desk.scrollTo({ top: desk.scrollTop + offset - desk.clientHeight / 2.6, behavior: "smooth" });
  }, [focusKey, ready]);

  const unplaced = boxes.some(({ mark, lines }) => mark.id === selectedId && lines.length === 0);

  const scale = loaded === null ? 1 : width / loaded.width;
  return (
    <div className={cn("relative w-fit overflow-hidden rounded-[4px] bg-white", className)}>
      {unplaced && (
        <p
          role="status"
          className="absolute inset-x-3 top-3 z-10 rounded-md bg-warning-weak px-3 py-2 text-sm text-warning"
        >
          Maddenin bu sayfadaki yeri işaretlenemedi. Alıntıyı sayfada arayın.
        </p>
      )}
      <Page
        pageNumber={pageNumber}
        width={width}
        renderTextLayer={false}
        renderAnnotationLayer={false}
        onLoadSuccess={(page) => {
          const viewport = page.getViewport({ scale: 1 });
          const base = { page: page.pageNumber, width: viewport.width, height: viewport.height };
          void page
            .getTextContent()
            .then((content) => content.items.filter((item) => "str" in item) as PdfTextItem[])
            .catch(() => [])
            .then((items) => setLoaded({ ...base, items }));
        }}
      />
      {/* İşaretler fare kısayoludur; aynı seçim klavyede bulgu listesinden yapılır. */}
      {boxes.flatMap(({ mark, lines }) =>
        lines.map((line, index) => {
          const selected = mark.id === selectedId;
          return (
            <span
              key={`${mark.id}:${index}`}
              ref={selected && index === 0 ? selectedRef : undefined}
              aria-hidden
              data-mark={selected ? "selected" : undefined}
              onClick={onMarkClick === undefined ? undefined : () => onMarkClick(mark.id)}
              className={cn(
                "absolute rounded-[1px]",
                selected ? "bg-evidence-strong mix-blend-multiply" : "mix-blend-darken",
                !selected && (mark.risk ? "bg-evidence-risk" : "bg-evidence"),
                onMarkClick !== undefined && "cursor-pointer",
                selected && index === 0 && "shadow-[-5px_0_0_var(--evidence-edge)]",
              )}
              style={{
                left: (line.x0 - PAD) * scale,
                top: (line.y0 - PAD) * scale,
                width: (line.x1 - line.x0 + 2 * PAD) * scale,
                height: (line.y1 - line.y0 + 2 * PAD) * scale,
              }}
            />
          );
        }),
      )}
    </div>
  );
}
