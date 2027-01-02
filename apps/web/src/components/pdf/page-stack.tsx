"use client";

import { Document } from "react-pdf";

import { PdfSheet, type PdfMark } from "@/components/pdf/pdf-sheet";
import { cn } from "@/lib/utils";

const WIDTH = 300;
/** Arkadan öne: en önemli sayfa en son (üstte) çizilir. */
const POSE = [
  "translate-x-[92px] translate-y-[64px] rotate-[10deg] group-hover:translate-x-[106px] group-hover:rotate-[14deg]",
  "translate-x-[62px] translate-y-[42px] rotate-[4deg]",
  "translate-x-[26px] translate-y-[34px] -rotate-[3deg] group-hover:translate-x-[14px] group-hover:-rotate-[6deg]",
];

/** Şartnamenin en çok bulgu taşıyan sayfaları, üst üste. Yalnız görsel. */
export function PageStack({
  file,
  pages,
  marks,
}: {
  file: Blob | null;
  /** Önem sırasıyla en çok üç sayfa. */
  pages: number[];
  marks: PdfMark[];
}) {
  const ordered = pages.slice(0, 3).reverse();
  const poses = POSE.slice(POSE.length - Math.max(1, file === null ? 3 : ordered.length));
  const sheet = (index: number) =>
    cn(
      "absolute origin-bottom rounded-[4px] bg-white shadow-md transition-transform duration-300 ease-emphasis",
      poses[index],
    );

  return (
    <div aria-hidden className="group absolute inset-0 overflow-hidden">
      {file === null ? (
        poses.map((_, index) => (
          <div key={index} className={cn(sheet(index), "h-[424px] w-[300px] p-7")}>
            <div className="h-2 w-2/5 bg-[#dcdbda]" />
            {Array.from({ length: 13 }, (_line, line) => (
              <div
                key={line}
                className={cn("mt-4 h-1.5", line === 4 || line === 5 ? "bg-evidence" : "bg-[#ecebea]")}
                style={{ width: `${[100, 94, 97, 62][line % 4]}%` }}
              />
            ))}
          </div>
        ))
      ) : (
        <Document file={file} loading="" error="">
          {ordered.map((page, index) => (
            <PdfSheet
              key={page}
              pageNumber={page}
              width={WIDTH}
              marks={marks}
              className={sheet(index)}
            />
          ))}
        </Document>
      )}
    </div>
  );
}
