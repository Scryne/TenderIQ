import { ArrowRight, Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { EvidenceDemo } from "@/components/marketing/evidence-demo";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-chrome";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { salesMailto } from "@/lib/sales";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: { absolute: "TenderIQ · Kaynağa bağlı ihale ve şartname analizi" },
  description:
    "Türkçe ihale şartnamelerini okur; gereksinim, risk, belge, takvim ve uygunluk bulgularını sayfası ve maddesiyle çıkarır. Kararı siz verirsiniz.",
};

const NAV_LINKS = [
  { href: "#kanit", label: "Kanıt" },
  { href: "#yetenekler", label: "Yetenekler" },
  { href: "#nasil-calisir", label: "Nasıl çalışır" },
  { href: "#fiyatlandirma", label: "Fiyatlandırma" },
  { href: "#guvenlik", label: "Güvenlik" },
] as const;

const WRAP = "mx-auto w-full max-w-[1320px] px-4 sm:px-6";

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <SiteHeader links={NAV_LINKS} />
      <main id="icerik" tabIndex={-1} className="flex-1 outline-none">
        <Hero />
        <Report />
        <Capabilities />
        <HowItWorks />
        <Pricing />
        <Security />
        <FinalCta />
      </main>
      <SiteFooter />
    </div>
  );
}

function Hero() {
  return (
    <section className={cn(WRAP, "pt-8 pb-16 lg:pt-6 lg:pb-24")}>
      <div className="grid items-end gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <h1 className="animate-rise text-4xl font-medium text-balance sm:text-5xl">
          Şartnamedeki her maddeyi kanıtıyla görün.
        </h1>
        <div className="animate-rise [animation-delay:80ms]">
          <p className="max-w-[56ch] text-lg text-ink-2">
            TenderIQ yüzlerce sayfalık ihale dosyasını okur; gereksinimleri, riskleri, istenen
            belgeleri ve tarihleri çıkarır. Her bulgu şartnamedeki sayfasına ve maddesine bağlıdır.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Link href="/register" className={buttonVariants({ size: "lg" })}>
              Ücretsiz başla
              <ArrowRight aria-hidden />
            </Link>
            <a href="#kanit" className={buttonVariants({ variant: "raised", size: "lg" })}>
              Örneği deneyin
            </a>
          </div>
          <p className="mt-3 text-sm text-ink-2">
            Ücretsiz planda ayda 3 doküman. Kredi kartı istenmez.
          </p>
        </div>
      </div>
      <div id="kanit" className="animate-rise mt-9 lg:mt-7 scroll-mt-20 [animation-delay:160ms]">
        <EvidenceDemo />
      </div>
      <p className="mt-4 text-ink-2">
        Örnek metindir; düğmeler çalışır. Uygulamada ortadaki sayfa, yüklediğiniz PDF&apos;in
        kendisidir.
      </p>
    </section>
  );
}

const REPORT_ROWS = [
  { text: "Geçici teminat, teklif bedelinin en az %3'ü", place: "s. 24, 7.3.1", decision: "Onaylandı", tone: "success" },
  { text: "Teminat süresi teklif geçerliliğini kapsamıyor", place: "s. 24, 7.3.2", decision: "Onaylandı", tone: "success" },
  { text: "TS EN ISO/IEC 27001 belgesi zorunlu", place: "s. 9, 7.2.3", decision: "Düzeltildi", tone: "info" },
  { text: "Günlük binde 3 gecikme cezası", place: "s. 42, 46.1", decision: "Onaylandı", tone: "success" },
] as const;

function Report() {
  return (
    <section className={cn(WRAP, "pb-20 lg:pb-28")}>
      <div className="grid items-center gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div>
          <h2 className="text-3xl font-medium sm:text-4xl">
            “Bunu nereden çıkardın?” sorusunun cevabı hep yanında
          </h2>
          <p className="mt-4 max-w-[56ch] text-lg text-ink-2">
            Karar verdiğiniz bulgular Word raporuna ve Excel kontrol listesine kaynağıyla birlikte
            girer. Kim, ne zaman, hangi kararı verdi saklanır; her karar geri alınabilir.
          </p>
          <p className="mt-4 max-w-[56ch] text-ink-2">
            Kamu ihale diliyle çalışır: idari ve teknik şartname, sözleşme tasarısı, zeyilname,
            yeterlik kriterleri.
          </p>
        </div>
        <div className="rounded-[4px] bg-paper px-5 py-7 text-paper-ink shadow-lg sm:px-9">
          <p className="text-xl font-bold">İhale inceleme raporu</p>
          <p className="mt-0.5 text-sm text-paper-ink-2">Örnek rapor, yönetici özeti sonrası ilk tablo</p>
          <ul className="mt-5 border-t-2 border-paper-ink">
            {REPORT_ROWS.map((row) => (
              <li
                key={row.text}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 border-b border-paper-line py-3 sm:grid-cols-[minmax(0,1fr)_110px_90px]"
              >
                <span className="font-medium max-sm:col-span-2">{row.text}</span>
                <span className="text-paper-ink-2">{row.place}</span>
                <span className="font-semibold">{row.decision}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-paper-ink-2">
            Kaynağına bağlanamayan bulgu rapora alınmaz, sayısı ayrıca yazılır.
          </p>
        </div>
      </div>
    </section>
  );
}

const AGENTS = [
  {
    name: "Gereksinimler",
    scope: "Teknik ve idari şartnamedeki her yükümlülük. Zorunlu olanlar ayrıca işaretlenir.",
    example: "TS EN ISO/IEC 27001 belgesi zorunlu",
    place: "s. 9, 7.2.3",
  },
  {
    name: "Belgeler",
    scope: "Sunulacak belge, sertifika ve teminatlar. Eksik evrak teklif gecesi değil, ilk gün görünür.",
    example: "İmza sirküleri veya imza beyannamesi",
    place: "s. 8, 7.1",
  },
  {
    name: "Riskler",
    scope: "Cezai şart, fesih, garanti ve ödeme maddeleri, şiddetine göre sıralı.",
    example: "Günlük binde 3 gecikme cezası",
    place: "s. 42, 46.1",
  },
  {
    name: "Takvim",
    scope: "Son teklif, teslim ve garanti süreleri; bütün ihaleleriniz panelde tek listede.",
    example: "Son teklif 18.11.2026, 10:30",
    place: "s. 1, 3.2",
  },
  {
    name: "Uygunluk",
    scope: "Yeterlik kriterleri ile firmanızın yetkinlik beyanı karşılaştırılır.",
    example: "Benzer iş deneyimi eşiği karşılanmıyor",
    place: "s. 9, 7.2.1",
  },
];

function Capabilities() {
  return (
    <section id="yetenekler" className="scroll-mt-16 bg-surface py-20 lg:py-28">
      <div className={cn(WRAP, "grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)]")}>
        <div className="lg:sticky lg:top-24 lg:self-start">
          <h2 className="text-3xl font-medium sm:text-4xl">Aynı dosyaya beş ayrı soru sorar</h2>
          <p className="mt-4 max-w-[46ch] text-lg text-ink-2">
            Her başlık kendi cevabını arar ve bulduğunu kaynağına bağlar. Siz okumakla değil, karar
            vermekle uğraşırsınız.
          </p>
        </div>
        <ul className="flex flex-col gap-2.5">
          {AGENTS.map((agent) => (
            <li
              key={agent.name}
              className="grid gap-x-8 gap-y-3 rounded-lg bg-surface-2 p-5 sm:grid-cols-2 sm:p-6"
            >
              <div>
                <h3 className="text-xl font-medium">{agent.name}</h3>
                <p className="mt-1.5 text-ink-2">{agent.scope}</p>
              </div>
              <div className="self-center rounded-[14px] bg-brand-weak px-4 py-3.5">
                <p className="text-sm font-semibold text-brand">{agent.place}</p>
                <p className="mt-0.5 font-medium">{agent.example}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const STEPS = [
  { title: "Yükleyin", body: "PDF, Word ya da Excel. Taranmış sayfalar OCR ile okunur." },
  { title: "Ayrıştırılır", body: "Sayfa, madde ve tablo yapısı korunur; her parçanın yeri saklanır." },
  { title: "İlgili yerler bulunur", body: "Anlam ve anahtar kelime araması birlikte çalışır." },
  { title: "Bulgular bağlanır", body: "Her bulgu bir pasaja bağlanır. Bağlanamayan elenir." },
  { title: "Siz karar verirsiniz", body: "Onaylar, düzeltir ya da reddedersiniz. Rapor hazırdır." },
];

function HowItWorks() {
  return (
    <section id="nasil-calisir" className={cn(WRAP, "scroll-mt-16 py-20 lg:py-28")}>
      <h2 className="max-w-[18ch] text-3xl font-medium sm:text-4xl">Dosyadan onaylı rapora</h2>
      <ol className="mt-10 grid gap-x-3 gap-y-7 lg:grid-cols-5">
        {STEPS.map((step, index) => (
          <li key={step.title}>
            <div
              aria-hidden
              className={cn(
                "h-9 rounded-[5px]",
                index === STEPS.length - 1 ? "hatch" : "bg-brand-fill",
              )}
            />
            <h3 className="mt-4 text-lg font-semibold">
              {index + 1}. {step.title}
            </h3>
            <p className="mt-1 max-w-[36ch] text-ink-2">{step.body}</p>
          </li>
        ))}
      </ol>
      <p className="mt-8 text-ink-2">
        İlk dört adım kendiliğinden ilerler. Taralı adım sizindir; karar makineye bırakılmaz.
      </p>
    </section>
  );
}

type Feature = string | { text: string; soon: true };

const PLANS: {
  name: string;
  price: string;
  period?: string;
  tagline: string;
  features: Feature[];
  cta: string;
  href: string;
  highlight?: boolean;
}[] = [
  {
    name: "Ücretsiz",
    price: "₺0",
    period: "ayda",
    tagline: "Denemek ve tekil ihaleler için.",
    features: [
      "3 doküman / ay",
      "35 sayfa / ay",
      "Gereksinim, risk, belge ve takvim çıkarımı",
      "Kaynak vurgulu inceleme",
      "Word ve Excel raporu",
    ],
    cta: "Ücretsiz başla",
    href: "/register",
  },
  {
    name: "Pro",
    price: "₺1.500",
    period: "ayda",
    tagline: "Düzenli teklif veren ekipler için.",
    features: [
      "60 doküman / ay",
      "390 sayfa / ay",
      "Uygunluk değerlendirmesi dahil beş başlık",
      "Ekip üyeleri ve roller",
      "Onay akışı ve düzenleme geçmişi",
      { text: "Öncelikli işleme kuyruğu", soon: true },
    ],
    cta: "Pro ile başla",
    href: "/register",
    highlight: true,
  },
  {
    name: "Kurumsal",
    price: "Özel",
    tagline: "Yüksek hacim ve özel gereksinimler için.",
    features: [
      "Sınırsız doküman ve sayfa",
      "Özel barındırma ve veri ikametgâhı",
      { text: "Tek oturum açma (SSO)", soon: true },
      { text: "Entegrasyon ve API erişimi", soon: true },
      { text: "Öncelikli destek ve hizmet seviyesi taahhüdü", soon: true },
    ],
    cta: "Satışla görüşün",
    href: salesMailto("Kurumsal plan"),
  },
];

function Pricing() {
  return (
    <section id="fiyatlandirma" className="scroll-mt-16 bg-surface py-20 lg:py-28">
      <div className={WRAP}>
        <h2 className="text-3xl font-medium sm:text-4xl">Ücretsiz deneyin, ihtiyaç oldukça büyütün</h2>
        <p className="mt-4 max-w-[60ch] text-lg text-ink-2">
          Kotalar dönem başında yenilenir. Planınızı istediğiniz zaman yükseltir, düşürür ya da
          iptal edersiniz.
        </p>
        <ul className="mt-10 grid items-stretch gap-3 lg:grid-cols-3">
          {PLANS.map((plan) => (
            <li
              key={plan.name}
              className={cn(
                "flex flex-col rounded-lg p-6",
                plan.highlight === true ? "bg-brand-weak" : "bg-surface-2",
              )}
            >
              <h3 className="text-xl font-semibold">{plan.name}</h3>
              <p className="mt-0.5 text-ink-2">{plan.tagline}</p>
              <p className="mt-5 flex items-baseline gap-2">
                <span className="text-4xl font-medium">{plan.price}</span>
                {plan.period !== undefined && <span className="text-ink-2">{plan.period}</span>}
              </p>
              <ul className="mt-6 mb-7 flex flex-1 flex-col gap-2.5">
                {plan.features.map((feature) => {
                  const soon = typeof feature !== "string";
                  const text = soon ? feature.text : feature;
                  return (
                    <li key={text} className={cn("flex items-start gap-2.5", soon && "text-ink-2")}>
                      {soon ? (
                        <span aria-hidden className="hatch mt-[3px] size-4 shrink-0 rounded-[4px]" />
                      ) : (
                        <Check aria-hidden className="mt-[3px] size-4 shrink-0 text-brand" strokeWidth={2.4} />
                      )}
                      <span>
                        {text}
                        {soon && <Badge className="ml-2 bg-surface">Yakında</Badge>}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <Link
                href={plan.href}
                className={buttonVariants({
                  variant: plan.highlight === true ? "primary" : "raised",
                  size: "lg",
                })}
              >
                {plan.cta}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const COMMITMENTS = [
  {
    title: "Verileriniz başka firmaya görünmez",
    body: "Her organizasyonun verisi veritabanı düzeyinde satır güvenliğiyle (RLS) ayrılır; ayrım uygulama koduna bırakılmaz.",
  },
  {
    title: "Dokümanlarınız model eğitiminde kullanılmaz",
    body: "Şartnameler yalnız sizin analizinizde işlenir. Alt işleyenler güven merkezinde listelenir.",
  },
  {
    title: "Kaynağı olmayan bulgu rapora girmez",
    body: "Çıkarım bir pasaja bağlanamıyorsa elenir. Uydurma bir sonuç yerine eksik bir rapor tercih edilir.",
  },
  {
    title: "Her karar izlenebilir",
    body: "Onay, düzeltme, ret, davet ve üyelik değişiklikleri kim ve ne zaman bilgisiyle yazılır.",
  },
  {
    title: "Silinen veri gerçekten silinir",
    body: "KVKK kapsamındaki silme talebi dokümanı, parçalarını, vektörlerini ve depolanan dosyayı birlikte kaldırır.",
  },
];

function Security() {
  return (
    <section id="guvenlik" className={cn(WRAP, "scroll-mt-16 py-20 lg:py-28")}>
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)]">
        <div>
          <h2 className="text-3xl font-medium sm:text-4xl">Şartnameniz ticari sırdır</h2>
          <p className="mt-4 max-w-[46ch] text-lg text-ink-2">
            Veri ayrımı, saklama süresi ve izlenebilirlik mimarinin içindedir.
          </p>
          <Link href="/trust" className={cn(buttonVariants({ variant: "raised" }), "mt-6")}>
            Güven merkezini inceleyin
            <ArrowRight aria-hidden />
          </Link>
        </div>
        <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
          {COMMITMENTS.map((item) => (
            <div key={item.title}>
              <dt className="text-lg font-semibold">{item.title}</dt>
              <dd className="mt-1.5 max-w-[48ch] text-ink-2">{item.body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className={WRAP}>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-7 rounded-xl bg-brand-fill px-6 py-12 text-white sm:px-12 lg:py-16">
        <div>
          <h2 className="max-w-[20ch] text-3xl font-medium sm:text-4xl">
            Bir sonraki şartnamede ilk bulguyu dakikalar içinde görün
          </h2>
          <p className="mt-3 max-w-[54ch] text-lg text-white/85">
            İlk ihalenizi ücretsiz planda inceleyin. Kurulum gerekmez.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/register"
            className={cn(buttonVariants({ size: "lg" }), "bg-white text-[#1b1719] hover:bg-white/90")}
          >
            Ücretsiz başla
            <ArrowRight aria-hidden />
          </Link>
          <a
            href={salesMailto("TenderIQ demo")}
            className={cn(buttonVariants({ size: "lg" }), "bg-white/15 text-white hover:bg-white/25")}
          >
            Demo isteyin
          </a>
        </div>
      </div>
    </section>
  );
}
