import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { ThemeToggle } from "@/components/theme-toggle";

export const metadata: Metadata = {
  title: "Tasarım kataloğu",
  // Kalıcı bir QA yüzeyi; arama motorlarına girmemesi gerekir.
  robots: { index: false, follow: false },
};

const LINKS = [
  { href: "/design/tokens", label: "Token'lar" },
  { href: "/design/preview", label: "Ekran önizlemeleri" },
];

/** Tasarım kataloğu: `scripts/shoot.mjs` sunucu olmadan buradan görüntü alır. */
export default function DesignLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-surface">
      <header className="sticky top-0 z-40 flex h-14 items-center gap-4 border-b border-border bg-surface px-5">
        <span className="font-semibold max-sm:hidden">
          TenderIQ tasarım kataloğu
        </span>
        <nav className="flex items-center gap-1">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-full px-3 py-1.5 text-ink-2 transition-colors duration-[120ms] hover:bg-hover hover:text-ink-1"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link
            href="/"
            className="rounded-full px-3 py-1.5 text-ink-2 hover:text-ink-1"
          >
            Siteye dön
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1320px] px-5 py-8 lg:px-8">{children}</main>
    </div>
  );
}
