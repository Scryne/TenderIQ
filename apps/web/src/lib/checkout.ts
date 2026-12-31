/**
 * Ödeme sayfası adresi gerçekten gidilebilir bir adres mi?
 *
 * Sağlayıcı adres yerine form HTML'i ya da çıplak bir belirteç döndürebilir;
 * bunu `location.href`e yazmak kullanıcıyı var olmayan bir sayfaya götürür.
 */
export function paymentPageUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
