import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk } from "next/font/google";
import { headers } from "next/headers";
import type { ReactNode } from "react";

import { Providers } from "@/components/providers";
import { Toaster } from "@/components/ui/sonner";

import "./globals.css";

// Tek değişken aile. Değişken <html>'de durur: --font-sans :root'ta çözülür, <body>'de tanımlı
// olsaydı geçersiz kalır ve sistem fontuna düşerdi. `latin-ext` zorunlu: İ ı Ğ ğ Ş ş onsuz yedek fonta düşer.
const hanken = Hanken_Grotesk({
  subsets: ["latin", "latin-ext"],
  variable: "--font-hanken",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "TenderIQ",
    template: "%s · TenderIQ",
  },
  description: "Yapay zekâ destekli ihale ve RFP analizi. Her bulgu kaynağına bağlı.",
  openGraph: { siteName: "TenderIQ", locale: "tr_TR", type: "website" },
  twitter: { card: "summary" },
};

// Next metadata API'si burada literal ister, CSS
// değişkeni kabul etmez. Değerler --canvas token'larıyla birebir aynıdır.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eeefee" },
    { media: "(prefers-color-scheme: dark)", color: "#110f10" },
  ],
};

/**
 * Kök layout.
 *
 * `headers()` okunuyor çünkü zorlayıcı CSP istek başına nonce üretiyor
 * (`proxy.ts`) ve `next-themes`in satır içi tema betiği o nonce'u taşımak
 * zorunda; taşımazsa politika betiği engeller ve sayfa tema seçimini
 * kaybeder. Bedeli bilinerek ödeniyor: bu okuma tüm rotaları dinamik render'a
 * geçirir (bkz. `lib/security/csp.ts`).
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang="tr" className={hanken.variable} suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
        <Providers nonce={nonce}>{children}</Providers>
        <Toaster />
      </body>
    </html>
  );
}
