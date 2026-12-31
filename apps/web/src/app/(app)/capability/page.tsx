"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardList, Info } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/shell/page-header";
import { EmptyState, InlineError } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { components } from "@tenderiq/api-client";

import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { apiErrorMessage, userMessage } from "@/lib/errors";
import { useCanWrite } from "@/lib/session";

/** Bir uygunluk analizinin anlamlı olması için beklenen en az beyan uzunluğu. */
const MIN_USEFUL_LENGTH = 200;

type CapabilityProfile = components["schemas"]["CapabilityProfileResponse"];

/** Sunucu sözleşmesi: `content: Field(max_length=100_000)`. */
const MAX_LENGTH = 100_000;

/** İlk beyan için başlık iskeleti: boş sayfa yerine neyin yazılacağını gösterir. */
const STARTER = [
  "Firma: (kuruluş yılı, uzmanlık alanı)",
  "Sertifikalar: (ör. ISO 9001, TS EN ISO/IEC 27001 — geçerlilik tarihleriyle)",
  "Ekip: (kadro sayısı, üretici sertifikalı uzmanlar)",
  "Referanslar: (yıl — kurum — iş — süre)",
  "Üretici yetkileri: (yetkili satıcı / iş ortağı olunan markalar)",
].join("\n");

export default function CapabilityProfilePage() {
  const queryClient = useQueryClient();
  const canWrite = useCanWrite();
  // Kullanıcının düzenlemesi; `null` = henüz dokunulmadı, sunucudaki içerik gösterilir.
  // Form içeriği bir efektle state'e KOPYALANMAZ, render sırasında türetilir: kopya
  // her veri gelişinde ek bir render tetikliyor, düzenleme başladıktan sonra gelen
  // tazelemeyi de ancak ayrı bir `dirty` bayrağıyla engelleyebiliyordu.
  const [draft, setDraft] = useState<string | null>(null);

  const profile = useQuery({
    queryKey: ["capability-profile"],
    queryFn: async () => {
      // Okuma ayrı uçtan: API'de "profil yok" 404'tür ve tarayıcı her 404'ü konsola ağ
      // hatası yazar; bu uç onu `null`a çevirir (bkz. app/api/capability-profile/route.ts).
      const response = await fetch("/api/capability-profile", { cache: "no-store" });
      if (!response.ok) throw new Error("Yetkinlik profili yüklenemedi.");
      return (await response.json()) as CapabilityProfile | null;
    },
  });

  // Kullanıcı düzenlemeye başladıysa sunucu tazelemesi taslağı ezmez.
  const dirty = draft !== null;
  const content = draft ?? profile.data?.content ?? "";

  const save = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/api/v1/capability-profile", { body: { content } });
      if (error !== undefined) {
        throw new Error(apiErrorMessage(error, "Profil kaydedilemedi. Bir kez daha deneyin."));
      }
      return data;
    },
    onSuccess: (saved) => {
      // Kaydedilen içerik önbelleğe hemen yazılır; taslak bırakılınca alan, yeniden
      // çekim bitmeden eski sunucu metnine bir anlığına geri dönmesin.
      queryClient.setQueryData(["capability-profile"], saved);
      setDraft(null);
      void queryClient.invalidateQueries({ queryKey: ["capability-profile"] });
      // Eylem sonucu geçmiş zamanla yazılır (§8.8).
      toast.success("Yetkinlik profili kaydedildi.");
    },
    onError: (error) => toast.error(userMessage(error)),
  });

  const trimmed = content.trim();
  const defined = profile.data != null;
  const tooShort = trimmed.length > 0 && trimmed.length < MIN_USEFUL_LENGTH;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Yetkinlik profili"
        description="Uygunluk analizi, şartname gereksinimlerini bu beyanla karşılaştırır."
        meta={
          profile.data === undefined ? undefined : defined ? (
            <Badge tone="success" dot>
              Tanımlı
            </Badge>
          ) : (
            <Badge tone="warning" dot>
              Tanımlı değil
            </Badge>
          )
        }
      />

      {/* Bağlam kutusu: kullanıcı bu alanın NİYE var olduğunu bilmezse
          yarım yazar ve uygunluk sekmesi boş çıkar. */}
      <div className="mb-4 flex items-start gap-3 rounded-lg border border-border bg-surface p-4">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-3" strokeWidth={1.75} />
        <p className="text-sm text-ink-2">
          Uygunluk, belge işlenirken kayıtlı olan beyana göre değerlendirilir; daha önce işlenmiş
          belgeler sonradan yazılan beyanla yeniden değerlendirilmez. Bu beyan boşken inceleme ekranındaki <span className="font-medium text-ink-1">Uygunluk</span>{" "}
          sekmesi sonuç üretemez. Ne kadar somut yazarsanız — sertifika numarası, referans proje
          adı, kadro sayısı — karşılanmayan maddeler o kadar isabetli çıkar.
        </p>
      </div>

      <Card>
        <CardHeader className="block">
          <CardTitle as="h2">Firma yetkinlik beyanı</CardTitle>
          <CardDescription>
            Referans projeler, sertifikalar (ör. ISO 9001, ISO 27001), kadro ve teknoloji
            yetkinliklerinizi serbest metin olarak yazın.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 pt-0">
          <Label htmlFor="capability-content" className="sr-only">
            Yetkinlik beyanı
          </Label>
          {!profile.isPending && !profile.isError && !defined && !dirty && (
            <EmptyState
              compact
              icon={ClipboardList}
              title="Henüz yetkinlik profili yok"
              description="Uygunluk sekmesi bu beyan olmadan sonuç üretmez. Başlıklarla başlayıp kendi bilgilerinizi yazın."
              action={
                canWrite ? (
                  <Button variant="secondary" onClick={() => setDraft(STARTER)}>
                    Başlıklarla başla
                  </Button>
                ) : undefined
              }
              className="mb-2"
            />
          )}
          {profile.isPending ? (
            <Skeleton className="h-56 w-full" />
          ) : (
            <Textarea
              id="capability-content"
              value={content}
              onChange={(event) => setDraft(event.target.value)}
              // Mevcut beyan okunamadıysa boş alan gösterilir; o hâldeyken yazmak
              // ve kaydetmek kayıtlı beyanı silerdi.
              readOnly={!canWrite || profile.isError}
              maxLength={MAX_LENGTH}
              placeholder={
                "12 yıllık kamu BT entegratörüyüz. ISO 9001 ve ISO 27001 belgelerimiz güncel.\n" +
                "45 kişilik yazılım ekibi: Java, .NET, PostgreSQL, Kubernetes.\n" +
                "Referans: 2024 — Karaova İl Özel İdaresi veri merkezi taşıma projesi (18 ay)."
              }
              className="min-h-56 text-sm leading-6"
              aria-describedby="capability-help"
            />
          )}
          {profile.isError && (
            <InlineError
              message={userMessage(profile.error)}
              onRetry={() => void profile.refetch()}
            />
          )}
          <div id="capability-help" className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-3">
              {formatNumber(trimmed.length)} karakter
              {tooShort && " — uygunluk analizi için kısa görünüyor"}
            </p>
            {defined && !dirty && (
              <p className="flex items-center gap-1.5 text-xs text-ink-3">
                <CheckCircle2 aria-hidden className="size-3.5 text-success" strokeWidth={2} />
                Kayıtlı
              </p>
            )}
          </div>
        </CardContent>
        <CardFooter className="justify-end">
          {dirty && <span className="mr-auto text-xs text-warning">Kaydedilmemiş değişiklik var</span>}
          {canWrite ? (
            <Button
              onClick={() => save.mutate()}
              loading={save.isPending}
              disabled={trimmed === "" || !dirty || profile.isError}
            >
              Profili kaydet
            </Button>
          ) : (
            <p className="text-xs text-ink-3">İzleyici rolü beyanı değiştiremez.</p>
          )}
        </CardFooter>
      </Card>
    </div>
  );
}
