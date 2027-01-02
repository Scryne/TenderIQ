---
version: alpha
name: TenderIQ
description: Türkçe ihale şartnamesi analizi. Gri zemin üstünde tek beyaz çalışma yüzeyi, siyah birincil eylem, mühür bordosu.
colors:
  canvas: "#eeefee"
  surface: "#ffffff"
  surface-2: "#f5f6f5"
  surface-3: "#e7e8e7"
  border: "#e3e3e2"
  border-strong: "#8f898c"
  ink-1: "#1b1719"
  ink-2: "#5b5558"
  ink-3: "#6a6467"
  primary: "#1b1719"
  primary-hover: "#3a3336"
  on-primary: "#ffffff"
  brand: "#8c1c3c"
  brand-hover: "#741430"
  on-brand: "#ffffff"
  brand-weak: "#f8eaee"
  success: "#14633b"
  success-weak: "#e5f4ea"
  warning: "#705100"
  warning-weak: "#fbf2d4"
  danger: "#a83a05"
  danger-weak: "#fdeee2"
  info: "#35507a"
  info-weak: "#eaeff6"
  paper: "#ffffff"
  paper-ink: "#1b1719"
  evidence: "#f7edc4"
  evidence-risk: "#fbd9bd"
  evidence-strong: "#f3b3c5"
typography:
  display:
    fontFamily: Hanken Grotesk
    fontSize: 60px
    fontWeight: 500
    lineHeight: 62px
    letterSpacing: -0.04em
  headline:
    fontFamily: Hanken Grotesk
    fontSize: 42px
    fontWeight: 500
    lineHeight: 46px
    letterSpacing: -0.035em
  page-title:
    fontFamily: Hanken Grotesk
    fontSize: 25px
    fontWeight: 500
    lineHeight: 30px
  figure:
    fontFamily: Hanken Grotesk
    fontSize: 32px
    fontWeight: 450
    lineHeight: 37px
    letterSpacing: -0.04em
  finding:
    fontFamily: Hanken Grotesk
    fontSize: 19px
    fontWeight: 500
    lineHeight: 25px
  body:
    fontFamily: Hanken Grotesk
    fontSize: 14.5px
    fontWeight: 400
    lineHeight: 21px
  label:
    fontFamily: Hanken Grotesk
    fontSize: 13.5px
    fontWeight: 400
    lineHeight: 20px
rounded:
  sm: 8px
  md: 10px
  lg: 16px
  xl: 18px
  full: 999px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 20px
  xl: 40px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    height: 38px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-brand:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.on-brand}"
    rounded: "{rounded.full}"
    height: 38px
  button-brand-hover:
    backgroundColor: "{colors.brand-hover}"
    textColor: "{colors.on-brand}"
  button-secondary:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink-1}"
    rounded: "{rounded.full}"
  button-secondary-hover:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.ink-1}"
  shell:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink-2}"
  frame:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-1}"
    rounded: "{rounded.xl}"
  card:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink-1}"
    rounded: "{rounded.lg}"
  finding-selected:
    backgroundColor: "{colors.brand-weak}"
    textColor: "{colors.brand}"
  badge-success:
    backgroundColor: "{colors.success-weak}"
    textColor: "{colors.success}"
  badge-warning:
    backgroundColor: "{colors.warning-weak}"
    textColor: "{colors.warning}"
  badge-danger:
    backgroundColor: "{colors.danger-weak}"
    textColor: "{colors.danger}"
  badge-info:
    backgroundColor: "{colors.info-weak}"
    textColor: "{colors.info}"
  paper:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.paper-ink}"
  paper-mark:
    backgroundColor: "{colors.evidence}"
    textColor: "{colors.paper-ink}"
  paper-mark-risk:
    backgroundColor: "{colors.evidence-risk}"
    textColor: "{colors.paper-ink}"
  paper-mark-selected:
    backgroundColor: "{colors.evidence-strong}"
    textColor: "{colors.paper-ink}"
---

# TenderIQ

## Overview

TenderIQ, ihaleye giren firmanın teklif ekibi içindir. Kullanıcı yüzlerce sayfalık bir şartnameyle, belli bir
teklif gününe yetişmeye çalışır. Ürünün tek vaadi: **her bulgu şartnamedeki sayfasına ve maddesine bağlıdır,
kararı insan verir.** Arayüz bu yüzden iki şeyi her ekranda gösterir: neyin karar beklediği ve kanıtın nerede
durduğu.

**İmza.** Gerçek şartname sayfası. Panelde üst üste duran belgeler, incelemede ortadaki kâğıt, tanıtımda
denenebilir örnek aynı nesnedir; vurgular onun üstündedir. Soyut illüstrasyon, ikon bulutu ya da yapay zekâ
parıltısı kullanılmaz.

**Mühür.** Bordo, kurum mührünün rengidir. Az görünür, göründüğü yerde bir karar vardır.

**Referanslar.** Baskın: FleetFlow panosu (gri kabuk, tek beyaz yüzey, büyük ince sayı, taralı doku). Alınmadı:
onun rengi, harita ağırlığı ve kart sayısı.

## Colors

Kesin değerlerin kaynağı `apps/web/src/app/globals.css`, koyu tema değerleri de oradadır. Bu dosyadaki frontmatter
açık temayı özetler; ikisi birlikte değişir.

- **Siyah** birincil eylemdir, sayfada bir tane olur.
- **Bordo** yalnız marka, karar bekleyen iş ve seçili kaynak içindir. Bordo düğme ürünün asıl işini taşır:
  onaylamak, incelemeye geçmek.
- **Turuncu (`danger`)** eleme riski ve hatadır. Bordodan ayrı durması bilinçlidir: "seçili" ile "tehlikeli" karışmaz.
- **Kâğıt** her temada beyazdır; vurgu renkleri de değişmez.
- Renk tek başına anlam taşımaz, yanında metin ya da ikon durur.

## Typography

Tek aile: Hanken Grotesk (`latin-ext`, Türkçe harfler için zorunlu). Sayılar sabit genişliklidir. Büyük sayı ince
ve sıkıdır (`.figure`), birimi yanında küçük ve gri yazılır: "3 madde", "45 gün önce".

Eş aralıklı font, büyük harfe çevrilmiş etiket (Türkçe "i" bozulur) ve başlık üstü küçük etiket kullanılmaz.

## Layout

- Kabuk gridir; içerik 18px köşeli tek beyaz yüzeyde akar. Solda menü, çalışma alanı ve kota; telefonda altta beş
  sekme.
- Referans ekran 1536×700'dür. Asıl eylem bu yükseklikte kaydırmadan görünür.
- İnceleme üç sütundur: kuyruk, belge, karar. Telefonda belge üstte, karar altında.
- Kart içinde kart yoktur. Ayrım boşlukla, gerekirse tek çizgiyle yapılır.

## Elevation & Depth

Gölge yalnız kâğıtta, açılır yüzeyde ve çalışma yüzeyinin kenarındadır. Kart gölgesizdir. Cam ve bulanıklık yoktur.

## Shapes

Düğme, süzgeç ve rozet hap biçimlidir. Kart 16px, yüzey 18px, alan 10px. Kâğıt 4px: gerçek sayfa gibi durur.

## Components

- **Taralı doku (`.hatch`)** henüz karar verilmemiş ya da doldurulmamış kısımdır. Her yerde aynı anlama gelir:
  ilerleme, kota, "yakında" özelliği. Süs olarak kullanılmaz.
- **`SegmentBar`, `DotMatrix`, `Meter`** sayının yanında durur, yerine geçmez.
- **`SourceRef`, `EvidenceQuote`**: sayfa, madde ve alıntı. Bulgu gösteren her yerde en az biri bulunur.
- **Karar düğmeleri** her zaman aynı sıradadır: Onayla, Reddet, Düzelt, Yorum yaz.
- **Silme** pencereyle onaylanır; pencere neyin gideceğini ve geri alınıp alınamayacağını söyler.
- **Durumlar**: dolu, boş, süzgeçte boş, yükleniyor, hata. Hepsi `/design/preview`'da görülür.

## Do's and Don'ts

- Sayıyı kullanıcının diliyle söyle: "3 madde elenmenize yol açabilir".
- Eksik analizi gizleme; kapsam dışı kalan belge ve kaynaksız bulgu sayısı ekranda yazar.
- Olmayan özelliği var gibi gösterme. Planlanan özellik "Yakında" etiketi ve taralı işaretle durur.
- Dayanağı olmayan ifade yazma ("en çok tercih edilen", "uyumlu" gibi).
- Uzun tire, orta nokta ayırıcı ve "X değil Y" kalıbıyla metin kurma.
- Yeni renk ya da boşluk değeri uydurma; token yoksa önce burada karar ver.

## Doğrulama

1. `node scripts/shoot.mjs <rota> <etiket> [--dark]` ile dört genişlikte görüntü al ve aç, bak.
2. Konsol hatası ve yatay taşma sıfır olmalı.
3. Açık ve koyu temayı, klavyeyle gezinmeyi ve izleyici rolünü dene.
4. Kararı `design/decisions.md` başına kısa bir kayıt olarak ekle.
