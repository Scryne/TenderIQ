import Link from "next/link";

import { Brand } from "@/components/brand";
import { SiteMenu } from "@/components/marketing/site-menu";
import { SkipLink } from "@/components/skip-link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Hukuki sayfalar; her altbilgide aynı sırayla. */
export const LEGAL_LINKS = [
  { href: "/kvkk", label: "Aydınlatma metni" },
  { href: "/sartlar", label: "Kullanım şartları" },
  { href: "/trust", label: "Güven merkezi" },
  { href: "/dpa", label: "Veri işleme sözleşmesi" },
] as const;

export function BrandLink() {
  return (
    <Link href="/" aria-label="TenderIQ ana sayfa" className="rounded-sm">
      <Brand />
    </Link>
  );
}

export function SiteHeader({ links = [] }: { links?: readonly { href: string; label: string }[] }) {
  return (
    <>
      <SkipLink />
      <header className="sticky top-0 z-40 bg-canvas">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center gap-2 px-4 sm:px-6">
          <BrandLink />
          {links.length > 0 && (
            <nav aria-label="Sayfa bölümleri" className="ml-6 hidden gap-1 lg:flex">
              {links.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="rounded-full px-3 py-2 font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink-1"
                >
                  {link.label}
                </a>
              ))}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-1.5">
            <Link href="/login" className={cn(buttonVariants({ variant: "ghost" }), "max-sm:hidden")}>
              Giriş yap
            </Link>
            <Link href="/register" className={buttonVariants()}>
              Ücretsiz başla
            </Link>
            <SiteMenu links={links} />
          </div>
        </div>
      </header>
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="mx-auto flex w-full max-w-[1320px] flex-wrap items-center justify-between gap-x-8 gap-y-5 px-4 py-10 sm:px-6">
      <BrandLink />
      <nav aria-label="Altbilgi" className="flex flex-wrap gap-x-5 gap-y-2 text-ink-2">
        {LEGAL_LINKS.map((link) => (
          <Link key={link.href} href={link.href} className="hover:text-ink-1 hover:underline">
            {link.label}
          </Link>
        ))}
        <Link href="/login" className="hover:text-ink-1 hover:underline">
          Giriş yap
        </Link>
      </nav>
      <p className="text-sm text-ink-2">© 2026 TenderIQ</p>
    </footer>
  );
}
