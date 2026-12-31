/**
 * Girişten sonra dönülecek yol — yalnız site içi.
 *
 * Dize ön ekiyle denetlemek yetmez: tarayıcı `/\evil.com` ve `/<sekme>/evil.com`
 * adreslerini de protokol-göreli sayar. URL ayrıştırıcısının kendisine sorulur.
 */
export function safeNextPath(next: string | null, fallback = "/panel"): string {
  if (next === null || !next.startsWith("/")) return fallback;
  const base = "http://site.invalid";
  try {
    const url = new URL(next, base);
    if (url.origin !== base) return fallback;
    const path = url.pathname + url.search + url.hash;
    return path.startsWith("//") ? fallback : path;
  } catch {
    return fallback;
  }
}
