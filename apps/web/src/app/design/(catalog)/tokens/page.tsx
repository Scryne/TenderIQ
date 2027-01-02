"use client";

import { Check, Download, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { useState } from "react";

import { EvidenceQuote, SourceRef } from "@/components/evidence";
import { DotMatrix, Figure, Meter, SegmentBar } from "@/components/metric";
import { FilterBar, FilterChip, ToggleChip } from "@/components/filters";
import { SectionHeader } from "@/components/shell/page-header";
import { EmptyState, ErrorState, FilterEmptyState, InlineError } from "@/components/states";
import { StatusPill } from "@/components/status-pill";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency, formatNumber, formatPercent } from "@/lib/format";

const SURFACES = [
  { name: "canvas", token: "--canvas", hint: "kabuk zemini" },
  { name: "surface", token: "--surface", hint: "çalışma yüzeyi" },
  { name: "surface-2", token: "--surface-2", hint: "kart, ikincil düğme" },
  { name: "surface-3", token: "--surface-3", hint: "belge masası, hover" },
  { name: "border", token: "--border", hint: "ayırıcı çizgi" },
  { name: "border-strong", token: "--border-strong", hint: "kontrol kenarlığı" },
];

const INKS = [
  { name: "ink-1", token: "--ink-1", hint: "başlık, ana metin" },
  { name: "ink-2", token: "--ink-2", hint: "açıklama, yardımcı satır" },
  { name: "ink-3", token: "--ink-3", hint: "sayı birimi" },
];

const COLORS = [
  { name: "accent", token: "--accent", hint: "birincil düğme, seçili hap" },
  { name: "brand-fill", token: "--brand-fill", hint: "onay, karar verilen kısım" },
  { name: "brand-weak", token: "--brand-weak", hint: "seçili satır, alıntı" },
  { name: "success", token: "--success", hint: "onaylandı, karşılanıyor" },
  { name: "warning", token: "--warning", hint: "zorunlu, kota eşiği" },
  { name: "danger", token: "--danger", hint: "eleme riski, hata" },
  { name: "info", token: "--info", hint: "sürüyor, düzeltildi" },
];

const TYPE_SCALE = [
  { cls: "text-5xl", label: "60/62", sample: "Tanıtım başlığı" },
  { cls: "text-4xl", label: "42/46", sample: "Bölüm başlığı, tanıtım" },
  { cls: "text-3xl", label: "32/37", sample: "Kimlik sayfası başlığı" },
  { cls: "text-2xl", label: "25/30", sample: "Sayfa başlığı" },
  { cls: "text-xl", label: "19/25", sample: "Bulgu cümlesi" },
  { cls: "text-lg", label: "16/23", sample: "Kart başlığı" },
  { cls: "text-base", label: "14,5/21", sample: "Arayüz metni, şartname gereksinimi" },
  { cls: "text-sm", label: "13,5/20", sample: "Yardımcı satır" },
  { cls: "text-xs", label: "12,5/17", sample: "Rozet" },
];

export default function DesignTokensPage() {
  const [filterA, setFilterA] = useState("all");
  const [filterB, setFilterB] = useState("high");
  const [toggle, setToggle] = useState(true);

  return (
    <div className="flex flex-col gap-12">
      <div>
        <h1 className="text-2xl font-medium">Token&apos;lar ve bileşenler</h1>
        <p className="mt-1 max-w-[68ch] text-ink-2">
          Kesin değerler <code>globals.css</code>, gerekçeler <code>DESIGN.md</code> içindedir.
        </p>
      </div>

      <section>
        <SectionHeader title="Yüzeyler" />
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
          {SURFACES.map((item) => (
            <div key={item.name} className="rounded-lg bg-surface-2 p-4">
              <div
                className="h-14 rounded-sm border border-border"
                style={{ background: `var(${item.token})` }}
              />
              <p className="mt-2.5 font-semibold">{item.name}</p>
              <p className="text-sm text-ink-2">{item.hint}</p>
            </div>
          ))}
        </div>
        <SectionHeader title="Mürekkep" className="mt-8" />
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
          {INKS.map((item) => (
            <div key={item.name} className="rounded-lg bg-surface-2 p-4">
              <p className="text-lg font-semibold" style={{ color: `var(${item.token})` }}>
                Şartname maddesi
              </p>
              <p className="mt-1.5 font-semibold">{item.name}</p>
              <p className="text-sm text-ink-2">{item.hint}</p>
            </div>
          ))}
        </div>
        <SectionHeader title="Renkler" className="mt-8" />
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
          {COLORS.map((item) => (
            <div key={item.name} className="rounded-lg bg-surface-2 p-4">
              <div
                className="h-14 rounded-sm border border-border"
                style={{ background: `var(${item.token})` }}
              />
              <p className="mt-2.5 font-semibold">{item.name}</p>
              <p className="text-sm text-ink-2">{item.hint}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <SectionHeader title="Tipografi" description="Hanken Grotesk; sayılar sabit genişlikli." />
        <div className="divide-y divide-border">
          {TYPE_SCALE.map((step) => (
            <div key={step.cls} className="flex flex-wrap items-baseline justify-between gap-4 py-3.5">
              <span className={`${step.cls} min-w-0 font-medium`}>{step.sample}</span>
              <span className="text-sm text-ink-2">{step.label}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-lg bg-surface-2 p-5">
          <p className="text-2xl font-medium">
            İstanbul Ağrı Şırnak Çorum Öğüt Üzüm ı İ ğ Ğ ş Ş ç Ç ö Ö ü Ü
          </p>
          <p className="mt-2 text-ink-2">
            2026/128764, {formatCurrency(1234567)}, {formatPercent(12.4)}, {formatNumber(184392)}
          </p>
        </div>
      </section>

      <section>
        <SectionHeader title="Kaynak dili" description="Her bulgu yerini ve alıntısını taşır." />
        <div className="grid items-start gap-3 lg:grid-cols-2">
          <EvidenceQuote
            quote="Geçici teminat mektubu, ihale tarihinden itibaren 90 gün geçerli olmalıdır."
            page={24}
            section="madde 7.3.2"
            documentName="idari-sartname.pdf"
          />
          <div className="rounded-lg bg-surface-2 p-5">
            <SourceRef page={42} section="madde 4.3.1" documentName="teknik-sartname.pdf" />
          </div>
        </div>
      </section>

      <section>
        <SectionHeader title="Sayı ve çizim" description="Dolu parça karar verilen, taralı parça bekleyen." />
        <div className="grid gap-3 lg:grid-cols-3">
          <div className="rounded-lg bg-surface-2 p-5">
            <Figure label="Eleme riski" value="4" unit="madde" tone="danger" qualifier="2 ihalede">
              <DotMatrix filled={4} total={21} tone="danger" />
            </Figure>
          </div>
          <div className="rounded-lg bg-surface-2 p-5">
            <Figure label="Verilen karar" value="18" unit="/ 46" qualifier="28 bulgu bekliyor" />
            <SegmentBar value={18} max={46} className="mt-3" />
          </div>
          <div className="flex flex-col gap-4 rounded-lg bg-surface-2 p-5">
            <Meter label="Doküman" used={52} limit={60} formatValue={formatNumber} />
            <Meter label="Sayfa" used={390} limit={390} formatValue={formatNumber} />
            <Meter label="Üye" used={3} limit={null} formatValue={formatNumber} />
          </div>
        </div>
      </section>

      <section>
        <SectionHeader title="Butonlar" description="Hap biçimli; 32, 38 ve 42 yükseklik. Bordo yalnız ürünün asıl işi için." />
        <div className="flex flex-col gap-4 rounded-lg bg-surface-2 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <Button>Yeni ihale</Button>
            <Button variant="brand">Bulguları incele</Button>
            <Button variant="secondary">
              <Download strokeWidth={1.75} /> Rapor indir
            </Button>
            <Button variant="ghost">Vazgeç</Button>
            <Button variant="danger">
              <Trash2 strokeWidth={1.75} /> Üyeyi çıkar
            </Button>
            <Button variant="danger-ghost">Oturumu kapat</Button>
            <Button variant="link">Tümünü gör</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
            <Button size="sm">
              <Plus strokeWidth={2} /> Yeni ihale
            </Button>
            <Button size="md">Orta</Button>
            <Button size="lg">Büyük</Button>
            <Button size="xs" variant="secondary">
              Küçük
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label="Onayla">
              <Check strokeWidth={2.5} />
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
            <Button loading>Kaydediliyor</Button>
            <Button variant="secondary" loading>
              Yükleniyor
            </Button>
            <Button disabled>Devre dışı</Button>
          </div>
        </div>
      </section>

      <section>
        <SectionHeader
          title="Rozetler"
          description="Renk tek başına anlam taşımaz; metin her zaman yazılır."
        />
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-2 p-5">
          <StatusPill tone="success" label="Onaylandı" />
          <StatusPill tone="warning" label="Zorunlu" />
          <StatusPill tone="danger" label="Yüksek risk" />
          <StatusPill tone="info" label="Analiz ediliyor" />
          <StatusPill tone="neutral" label="Onay bekliyor" />
          <Badge tone="ink">İnsan onayı</Badge>
          <Badge tone="outline">Cezai şart</Badge>
          <Badge tone="danger" dot>
            <ShieldAlert strokeWidth={2} /> Karşılanmıyor
          </Badge>
        </div>
      </section>

      <section>
        <SectionHeader title="Form alanları" description="Hata ve yardım metni alanın altındadır." />
        <div className="grid max-w-[480px] gap-4 rounded-lg bg-surface-2 p-5">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="demo-title">
              İhale başlığı <span className="text-danger">*</span>
            </Label>
            <Input id="demo-title" placeholder="2026/128764 Bilgi işlem altyapı yenileme" />
            <p className="text-sm text-ink-2">İhale kayıt numarası ve konusu.</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="demo-error">E-posta</Label>
            <Input id="demo-error" aria-invalid defaultValue="ad.soyad@" />
            <p className="text-sm text-danger">
              E-posta adresi ad@site.com biçiminde olmalı.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="demo-select">Doküman türü</Label>
            <Select defaultValue="technical">
              <SelectTrigger id="demo-select" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="technical">Teknik şartname</SelectItem>
                <SelectItem value="administrative">İdari şartname</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="demo-textarea">Yetkinlik beyanı</Label>
            <Textarea id="demo-textarea" placeholder="ISO 27001 belgemiz güncel…" />
          </div>
          <label className="flex items-center gap-2 text-sm text-ink-2">
            <Checkbox defaultChecked /> Onay bekleyenleri dahil et
          </label>
        </div>
      </section>

      <section>
        <SectionHeader title="Segment, sekme ve süzgeç" description="Varsayılandan farklı süzgeç dolu görünür." />
        <div className="flex flex-col gap-5 rounded-lg bg-surface-2 p-5">
          <Tabs defaultValue="requirements" className="gap-0">
            <TabsList variant="segment">
              <TabsTrigger value="requirements">Gereksinimler</TabsTrigger>
              <TabsTrigger value="deliverables">Belgeler</TabsTrigger>
              <TabsTrigger value="risks">Riskler</TabsTrigger>
              <TabsTrigger value="timeline">Takvim</TabsTrigger>
            </TabsList>
            {["requirements", "deliverables", "risks", "timeline"].map((value) => (
              <TabsContent key={value} value={value} className="pt-2 text-sm text-ink-2">
                Seçilen sekmenin içeriği.
              </TabsContent>
            ))}
          </Tabs>
          <Tabs defaultValue="general" className="gap-0">
            <TabsList variant="underline">
              <TabsTrigger value="general">Genel</TabsTrigger>
              <TabsTrigger value="history">Geçmiş</TabsTrigger>
              <TabsTrigger value="documents">Belgeler</TabsTrigger>
            </TabsList>
            {["general", "history", "documents"].map((value) => (
              <TabsContent key={value} value={value} className="pt-2 text-sm text-ink-2">
                Seçilen sekmenin içeriği.
              </TabsContent>
            ))}
          </Tabs>
          <FilterBar dirty onReset={() => setFilterB("all")}>
            <FilterChip
              label="Tüm türler"
              value={filterA}
              options={[
                { value: "technical", label: "Teknik" },
                { value: "administrative", label: "İdari" },
              ]}
              onChange={setFilterA}
            />
            <FilterChip
              label="Tüm şiddetler"
              value={filterB}
              options={[
                { value: "high", label: "Yüksek" },
                { value: "medium", label: "Orta" },
              ]}
              onChange={setFilterB}
            />
            <ToggleChip label="Yalnız zorunlu" pressed={toggle} onPressedChange={setToggle} />
          </FilterBar>
        </div>
      </section>

      <section>
        <SectionHeader
          title="Durum tasarımı"
          description="Beş durum da kodlanır. Boş durum bir davettir, hata çözüm söyler."
        />
        <div className="grid gap-4 lg:grid-cols-2">
          <EmptyState
            icon={Plus}
            title="Henüz ihale projesi yok"
            description="Bir proje açıp şartnameyi yükleyin; analiz kendiliğinden başlar."
            action={<Button>Yeni ihale</Button>}
          />
          <FilterEmptyState query="teminat" onReset={() => undefined} />
          <ErrorState detail="HTTP 503, req_a8f2c1" onRetry={() => undefined} />
          <Card>
            <CardHeader className="block">
              <CardTitle>Kart içi durumlar</CardTitle>
              <CardDescription>Kısmi hata sayfayı çökertmez.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 pt-0">
              <InlineError
                message="Uygunluk sonuçları yüklenemedi."
                onRetry={() => undefined}
              />
              <div className="flex flex-col gap-2">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}
