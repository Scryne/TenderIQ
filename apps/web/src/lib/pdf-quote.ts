/**
 * Şartname alıntısının sayfadaki satırlarını bulur.
 *
 * Ayrıştırıcının kutusu paragrafın tamamını kapsar; bulgu ise çoğu zaman tek
 * cümledir. Alıntı PDF'in metin katmanında aranır, bulunursa yalnız o satırlar
 * işaretlenir. Bulunamazsa çağıran kutuya düşer (taranmış sayfada metin yoktur).
 */

export type Box = { x0: number; y0: number; x1: number; y1: number };

/** pdf.js `TextItem`ın kullanılan alanları; `transform` sol alt köşeye göredir (pt). */
export type PdfTextItem = { str: string; transform: number[]; width: number; height: number };

/** Boşluk, tire ve tırnak farkları ayrıştırıcıdan gelir; eşleşmeyi bozmamalı. */
function normalize(char: string): string {
  if (/[\s\u00ad]/.test(char)) return "";
  if (/[\u2010-\u2015\u2212]/.test(char)) return "-";
  if (/[\u2018\u2019\u201a\u2032]/.test(char)) return "'";
  if (/[\u201c-\u201f\u2033]/.test(char)) return '"';
  return char.normalize("NFC").toLocaleLowerCase("tr-TR");
}

export function findQuoteBoxes(
  items: PdfTextItem[],
  pageHeight: number,
  quote: string,
  near: Box | null,
): Box[] {
  let text = "";
  const origin: { item: number; offset: number }[] = [];
  items.forEach((item, index) => {
    for (let offset = 0; offset < item.str.length; offset += 1) {
      for (const char of normalize(item.str[offset])) {
        text += char;
        origin.push({ item: index, offset });
      }
    }
  });
  const needle = [...quote].map(normalize).join("");
  if (needle.length < 3) return [];

  let best: Box[] = [];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + 1)) {
    const boxes = boxesFor(items, pageHeight, origin.slice(at, at + needle.length));
    // Aynı cümle sayfada birden çok geçebilir: paragraf kutusuna en yakını seçilir.
    const distance = near === null || boxes.length === 0 ? 0 : Math.abs(boxes[0].y0 - near.y0);
    if (distance < bestDistance) {
      best = boxes;
      bestDistance = distance;
    }
    if (near === null) break;
  }
  return best;
}

function boxesFor(
  items: PdfTextItem[],
  pageHeight: number,
  chars: { item: number; offset: number }[],
): Box[] {
  const spans = new Map<number, { from: number; to: number }>();
  for (const { item, offset } of chars) {
    const span = spans.get(item);
    if (span === undefined) spans.set(item, { from: offset, to: offset + 1 });
    else span.to = offset + 1;
  }

  const lines: Box[] = [];
  for (const [index, span] of spans) {
    const item = items[index];
    const size = item.height || Math.hypot(item.transform[2], item.transform[3]);
    const perChar = item.width / item.str.length;
    const baseline = pageHeight - item.transform[5];
    const box = {
      x0: item.transform[4] + span.from * perChar,
      x1: item.transform[4] + span.to * perChar,
      y0: baseline - size * 0.9,
      y1: baseline + size * 0.28,
    };
    const last = lines.at(-1);
    if (last !== undefined && Math.abs(last.y1 - box.y1) < size * 0.5) {
      last.x0 = Math.min(last.x0, box.x0);
      last.x1 = Math.max(last.x1, box.x1);
      last.y0 = Math.min(last.y0, box.y0);
      last.y1 = Math.max(last.y1, box.y1);
    } else {
      lines.push(box);
    }
  }
  return lines;
}
