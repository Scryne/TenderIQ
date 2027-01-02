import { LEGAL_CONFIG } from "@/config/legal.config";

/** Satış adresi yapılandırmadan gelir; boşken yerel yer tutucu kullanılır. */
export function salesMailto(subject: string): string {
  const address = LEGAL_CONFIG.company.salesEmail ?? "satis@tenderiq.local";
  return `mailto:${address}?subject=${encodeURIComponent(subject)}`;
}
