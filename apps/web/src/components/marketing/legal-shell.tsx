import type { ReactNode } from "react";

import { SiteFooter, SiteHeader } from "@/components/marketing/site-chrome";
import { Notice } from "@/components/notice";
import {
  LEGAL_CONFIG,
  SUB_PROCESSORS,
  missingLegalFields,
} from "@/config/legal.config";

/**
 * Yapılandırmadan gelen bir değeri basar; değer yoksa **göze batan** bir
 * eksik-alan işareti gösterir.
 *
 * Bilinçli olarak dikkat çekicidir: bir hukuki metinde eksik alanın sessizce
 * boş kalması, yanlış bilgi vermekten tehlikelidir çünkü kimse fark etmez.
 * Değerler `config/legal.config.ts`ten okunur; metinlerde sabit yazılmaz.
 */
export function Value({ value, field }: { value?: string; field: string }) {
  if (value !== undefined && value !== "") return <>{value}</>;
  return (
    <span
      title={`legal.config.ts → ${field}`}
      className="rounded-[5px] bg-warning-weak px-1.5 py-0.5 text-sm font-semibold break-all text-warning"
    >
      [{field}]
    </span>
  );
}

export type LegalSectionData = { id: string; title: string; body: ReactNode };

export function LegalPage({
  title,
  intro,
  sections,
}: {
  title: string;
  intro: string;
  /**
   * Bölümler **veri olarak** verilir; içindekiler listesi buradan üretilir.
   * JSX çocuk olarak alınsaydı içindekiler elle yazılırdı ve bir hukuki
   * metinde başlık ile içindekiler listesinin ayrışması kabul edilemez.
   */
  sections: LegalSectionData[];
}) {
  // Taslak durumu ELLE ayarlanmaz, veriden türetilir: `draft={false}` yazılabilse
  // bir alan eksikken de yayına alınabilir ve uyarı sessizce kaybolurdu.
  const missing = missingLegalFields();
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <SiteHeader />
      <main
        id="icerik"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1320px] flex-1 px-2 outline-none sm:px-6"
      >
        <div className="rounded-xl bg-surface px-5 py-10 shadow-frame sm:px-10 lg:px-16 lg:py-16">
          <div className="max-w-[68ch]">
            <h1 className="text-4xl font-medium">{title}</h1>
            <p className="mt-4 text-lg text-ink-2">{intro}</p>
            <p className="mt-3 text-sm text-ink-2">Son güncelleme: {LEGAL_CONFIG.lastUpdated}</p>
            {missing.length > 0 && (
              <Notice tone="warning" className="mt-7">
                Bu metin <strong className="font-semibold">taslaktır</strong>; işaretli alanlar
                doldurulmadan ve hukuk onayı alınmadan yayına alınmamalıdır. Eksik alan sayısı:{" "}
                {missing.length}. Ayrıntı depo kökündeki LEGAL_TODO.md dosyasında.
              </Notice>
            )}
          </div>

          <div className="mt-10 grid gap-x-16 gap-y-10 lg:grid-cols-[260px_minmax(0,68ch)]">
            <nav aria-label="İçindekiler" className="lg:sticky lg:top-24 lg:self-start">
              <p className="font-semibold">İçindekiler</p>
              <ol className="mt-2 flex flex-col">
                {sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="-mx-2.5 block rounded-md px-2.5 py-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink-1"
                    >
                      {section.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
            <div className="flex min-w-0 flex-col gap-11">
              {sections.map((section) => (
                <section key={section.id} id={section.id} className="scroll-mt-24">
                  <h2 className="text-xl font-semibold">{section.title}</h2>
                  <div className="mt-3 flex flex-col gap-4 text-[15.5px] leading-[1.65] text-ink-2">
                    {section.body}
                  </div>
                </section>
              ))}
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

/** Madde listesi — hukuki metinlerde en sık kullanılan blok. */
export function LegalList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item, index) => (
        <li key={index} className="flex gap-2.5">
          <span aria-hidden className="mt-[11px] size-1 shrink-0 rounded-full bg-ink-3" />
          <span className="min-w-0 flex-1">{item}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * VERBİS kayıt durumu — üç duruma göre üç farklı metin.
 *
 * Yükümlülük eşiği (yıllık çalışan sayısı > 50 **veya** yıllık mali bilanço
 * toplamı > 25 milyon TL; ayrıca ana faaliyeti özel nitelikli veri işlemek
 * olanlar eşiksiz yükümlü) şirketin mali verisine bağlıdır ve koddan
 * bilinemez. Bu yüzden karar `legal.config.ts`teki `verbisStatus` alanına
 * bırakılır; `belirlenmedi` iken metin durumu **saklamaz**, açıkça yazar.
 */
export function VerbisNotice() {
  const status = LEGAL_CONFIG.verbisStatus;
  if (status === "kayitli") {
    return (
      <p>
        Veri sorumlusu, Veri Sorumluları Sicili&apos;ne (VERBİS){" "}
        <strong className="font-medium text-ink-1">kayıtlıdır</strong>.
      </p>
    );
  }
  if (status === "muaf") {
    return (
      <p>
        Veri sorumlusu, yıllık çalışan sayısı ve mali bilanço toplamı bakımından VERBİS kayıt
        yükümlülüğü eşiklerinin altında kaldığından{" "}
        <strong className="font-medium text-ink-1">kayıt yükümlülüğüne tabi değildir</strong>.
        Eşikler aşıldığında kayıt yapılır ve bu metin güncellenir.
      </p>
    );
  }
  return (
    <p>
      VERBİS kayıt yükümlülüğü, yıllık çalışan sayısı ve mali bilanço toplamı eşiklerine göre
      belirlenir;{" "}
      <Value value={undefined} field="verbisStatus" />; değerlendirme tamamlandığında bu bölüm
      güncellenecektir.
    </p>
  );
}

/**
 * Alt işleyen tablosu — liste `config/legal.config.ts`teki `SUB_PROCESSORS`ten
 * gelir ve o liste **kodda gerçekten kullanılan** sağlayıcılardan türetilmiştir
 * (boto3/R2, sentry-sdk, anthropic/openai/ollama, langfuse, `*_PROVIDER`
 * anahtarları). Bölgeler yapılandırmadan okunur; sabit yazılmaz.
 */
export function SubProcessorTable() {
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full border-collapse text-base">
        <thead>
          <tr className="bg-surface-2">
            <th
              scope="col"
              className="border-b border-border px-4 py-3 text-left text-sm font-semibold text-ink-1"
            >
              Sağlayıcı ve amaç
            </th>
            <th
              scope="col"
              className="border-b border-border px-4 py-3 text-left text-sm font-semibold text-ink-1"
            >
              Veri ve işleme bölgesi
            </th>
          </tr>
        </thead>
        <tbody>
          {SUB_PROCESSORS.map((processor) => (
            <tr key={processor.purpose} className="border-b border-border last:border-b-0">
              <td className="px-4 py-3 align-top text-ink-1">
                <Value
                  value={processor.name}
                  field={processor.configuredBy ?? "alt-işleyen adı"}
                />
                , {processor.purpose}
              </td>
              <td className="px-4 py-3 align-top text-ink-2">
                {processor.dataCategory}
                {processor.regionKey !== undefined && (
                  <>
                    {", "}
                    <Value
                      value={LEGAL_CONFIG.regions[processor.regionKey]}
                      field={`regions.${processor.regionKey}`}
                    />
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Veri sınıfı → süre gibi iki sütunlu tablolar için. */
export function LegalTable({
  headers,
  rows,
}: {
  headers: [string, string];
  rows: [ReactNode, ReactNode][];
}) {
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full border-collapse text-base">
        <thead>
          <tr className="bg-surface-2">
            {headers.map((header) => (
              <th
                key={header}
                scope="col"
                className="border-b border-border px-4 py-3 text-left text-sm font-semibold text-ink-1"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-b border-border last:border-b-0">
              <td className="px-4 py-3 align-top text-ink-1">{row[0]}</td>
              <td className="px-4 py-3 align-top text-ink-2">{row[1]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
