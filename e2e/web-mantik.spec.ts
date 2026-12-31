import { expect, test } from "@playwright/test";

import { paymentPageUrl } from "@/lib/checkout";
import { apiErrorMessage } from "@/lib/errors";
import { daysUntil, formatDeadline } from "@/lib/format";
import { safeNextPath } from "@/lib/next-path";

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
