import { expect, test } from "@playwright/test";

import { paymentPageUrl } from "@/lib/checkout";
import { apiErrorMessage } from "@/lib/errors";
import { daysUntil, formatDeadline } from "@/lib/format";
import { safeNextPath } from "@/lib/next-path";
import { findQuoteBoxes, type PdfTextItem } from "@/lib/pdf-quote";

/** Web'in saf mantığı — tarayıcı açmadan. */

test("giriş sonrası dönüş yalnız site içine olur", () => {
  expect(safeNextPath("/tenders/1/review?x=1")).toBe("/tenders/1/review?x=1");
  for (const evil of [
    null,
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "/\t/evil.com",
    "/\n//evil.com",
    "/.//evil.com",
    "javascript:alert(1)",
  ]) {
    const path = safeNextPath(evil);
    expect(new URL(path, "http://site.test").origin, String(evil)).toBe("http://site.test");
    expect(path.startsWith("//"), String(evil)).toBe(false);
  }
});

test("kalan gün İstanbul gününe göre sayılır", () => {
  // 2026-12-31 22:30 UTC = İstanbul'da 1 Ocak 01:30.
  const now = new Date("2026-12-31T22:30:00Z");
  expect(daysUntil(new Date(2027, 0, 1), now)).toBe(0);
  expect(formatDeadline(new Date(2027, 0, 1), now)).toBe("bugün");
  expect(formatDeadline(new Date(2027, 0, 2), now)).toBe("yarın");
  expect(formatDeadline(new Date(2026, 11, 31), now)).toBe("1 gün geçti");
});

test("ödeme sayfası yalnız https adresse açılır", () => {
  expect(paymentPageUrl("https://odeme.example.com/x?t=1")).toBe("https://odeme.example.com/x?t=1");
  for (const value of ["tok_123", "<script>1</script>", "javascript:alert(1)", "http://x.test", ""]) {
    expect(paymentPageUrl(value), value).toBeNull();
  }
});

test("sunucu mesajı varsa o, yoksa genel metin gösterilir", () => {
  expect(apiErrorMessage({ error: { message: "Kota doldu." } }, "genel")).toBe("Kota doldu.");
  for (const value of [null, undefined, "", "<html>", { error: {} }, { error: { message: "" } }]) {
    expect(apiErrorMessage(value, "genel")).toBe("genel");
  }
});

/** Her harf 10 pt geniş; `y` sayfanın altından ölçülür (pdf.js gibi). */
const line = (str: string, x: number, y: number): PdfTextItem => ({
  str,
  transform: [10, 0, 0, 10, x, y],
  width: str.length * 10,
  height: 10,
});

test("alıntı yalnız geçtiği satırlarda işaretlenir", () => {
  const items = [line("7.3.2. Geçici teminat", 50, 700), line("90 gün geçerlidir. Teklif", 50, 680)];
  const boxes = findQuoteBoxes(items, 800, "Geçici teminat 90 gün geçerlidir.", null);
  expect(boxes).toHaveLength(2);
  expect(boxes[0].x0).toBe(50 + "7.3.2. ".length * 10);
  expect(boxes[1].x0).toBe(50);
  expect(boxes[1].x1).toBe(50 + "90 gün geçerlidir.".length * 10);
  expect(boxes[0].y0).toBeLessThan(boxes[1].y0);
});

test("alıntı tire, tırnak, boşluk ve büyük harf farkına takılmaz", () => {
  const items = [line("İDARİ  ŞARTNAME’NİN 7–8. MADDESİ", 0, 500)];
  expect(findQuoteBoxes(items, 800, "idari şartname'nin 7-8. maddesi", null)).toHaveLength(1);
});

test("aynı cümle iki yerdeyse paragraf kutusuna yakın olan seçilir", () => {
  const items = [line("Ceza uygulanır", 0, 700), line("Başka madde", 0, 400), line("Ceza uygulanır", 0, 100)];
  const near = { x0: 0, y0: 690, x1: 200, y1: 705 };
  expect(findQuoteBoxes(items, 800, "Ceza uygulanır", near)[0].y0).toBeGreaterThan(600);
  expect(findQuoteBoxes(items, 800, "Ceza uygulanır", null)[0].y0).toBeLessThan(200);
});

test("sayfada olmayan ya da çok kısa alıntı hiçbir şey işaretlemez", () => {
  const items = [line("Geçici teminat", 0, 700)];
  expect(findQuoteBoxes(items, 800, "Kesin teminat", null)).toEqual([]);
  expect(findQuoteBoxes(items, 800, "Ge", null)).toEqual([]);
  expect(findQuoteBoxes([], 800, "Geçici teminat", null)).toEqual([]);
});
