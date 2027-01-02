import { Check } from "lucide-react";
import type { ReactNode } from "react";

import { BrandLink } from "@/components/marketing/site-chrome";
import { SPECIMEN_FINDINGS, SpecimenPage } from "@/components/marketing/specimen";
import { Badge } from "@/components/ui/badge";

/** Kimlik sayfaları: solda form, sağda ürünün yaptığı iş (1024px altında kalkar). */
export function AuthLayout({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-dvh bg-canvas p-2 sm:p-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <main className="flex min-w-0 flex-col items-center rounded-xl bg-surface px-5 py-7 shadow-frame sm:px-10">
        <div className="w-full max-w-[400px]">
          <BrandLink />
        </div>
        <div className="flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">
          <h1 className="text-3xl font-medium">{title}</h1>
          {description !== undefined && <p className="mt-2 text-ink-2">{description}</p>}
          <div className="mt-7">{children}</div>
        </div>
        {footer !== undefined && (
          <div className="w-full max-w-[400px] text-ink-2">{footer}</div>
        )}
      </main>
      <aside className="hidden min-w-0 flex-col justify-center px-10 py-8 lg:flex xl:px-16">
        <p className="max-w-[16ch] text-4xl font-medium text-balance">
          Kaynağı olmayan bulgu rapora girmez.
        </p>
        <p className="mt-3 max-w-[52ch] text-lg text-ink-2">
          Her gereksinim, risk ve belge şartnamedeki sayfasına ve maddesine bağlı gelir. Kararı
          siz verirsiniz.
        </p>
        <div className="relative mt-8 max-w-[600px] pb-16">
          <SpecimenPage active="sure" />
          <div className="absolute right-0 bottom-0 w-[330px] rounded-lg bg-overlay p-4 shadow-lg xl:-right-6">
            <Badge tone="danger">Yüksek risk</Badge>
            <p className="mt-2 font-medium">{SPECIMEN_FINDINGS[1].text}</p>
            <p className="mt-2.5 flex items-center gap-1.5 text-sm text-ink-2">
              <Check aria-hidden className="size-4 text-success" strokeWidth={2.4} />
              İnceleyen onayladı, sayfa 24
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}

/** Tek sonuç bildiren sayfalar: e-posta doğrulama, davet, 404. */
export function AuthNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-[460px] rounded-xl bg-surface p-7 shadow-frame sm:p-9">
        <BrandLink />
        <h1 className="mt-8 text-2xl font-medium">{title}</h1>
        <div className="mt-3 flex flex-col gap-4 text-ink-2">{children}</div>
      </div>
    </main>
  );
}
