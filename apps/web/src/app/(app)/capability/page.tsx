"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ClipboardList } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/shell/page-header";
import { EmptyState, InlineError } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

const CHECKLIST = [
  "Sertifikalar: adı, numarası ve geçerlilik tarihi",
  "Referans işler: yıl, kurum, işin konusu, bedeli ve süresi",
  "Kadro: kişi sayısı ve üretici sertifikalı uzmanlar",
  "Yetkili satıcısı ya da iş ortağı olduğunuz markalar",
];

/** İlk beyan için başlık iskeleti: boş sayfa yerine neyin yazılacağını gösterir. */
const STARTER = [
  "Firma: (kuruluş yılı, uzmanlık alanı)",
  "Sertifikalar: (ör. ISO 9001, TS EN ISO/IEC 27001, geçerlilik tarihleriyle)",
  "Ekip: (kadro sayısı, üretici sertifikalı uzmanlar)",
  "Referanslar: (yıl, kurum, iş, süre)",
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
      toast.success("Yetkinlik profili kaydedildi.");
    },
    onError: (error) => toast.error(userMessage(error)),
  });

  const trimmed = content.trim();
  const defined = profile.data != null;
  const tooShort = trimmed.length > 0 && trimmed.length < MIN_USEFUL_LENGTH;

  return (
    <>
      <PageHeader
        title="Yetkinlik profili"
        description="Uygunluk analizi, şartname gereksinimlerini bu beyanla karşılaştırır."
        meta={
          profile.data === undefined ? undefined : defined ? (
            <Badge tone="success">
              <Check aria-hidden strokeWidth={2.6} />
              Tanımlı
            </Badge>
          ) : (
            <Badge tone="warning">Tanımlı değil</Badge>
          )
        }
        actions={
          canWrite && (
            <Button
              onClick={() => save.mutate()}
              loading={save.isPending}
              disabled={trimmed === "" || !dirty || profile.isError}
            >
              Profili kaydet
            </Button>
          )
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-labelledby="beyan-baslik" className="flex min-w-0 flex-col gap-3">
          <h2 id="beyan-baslik" className="sr-only">
            Firma yetkinlik beyanı
          </h2>
          {!canWrite && <p className="text-ink-2">İzleyici rolü beyanı değiştiremez.</p>}
          {!profile.isPending && !profile.isError && !defined && !dirty && (
            <EmptyState
              compact
              icon={ClipboardList}
              title="Henüz yetkinlik profili yok"
              description="Uygunluk değerlendirmesi bu beyan olmadan sonuç üretmez. Başlıklarla başlayıp kendi bilgilerinizi yazın."
              action={
                canWrite ? (
                  <Button variant="raised" onClick={() => setDraft(STARTER)}>
                    Başlıklarla başla
                  </Button>
                ) : undefined
              }
            />
          )}
          {profile.isError && (
            <InlineError
              message={userMessage(profile.error)}
              onRetry={() => void profile.refetch()}
            />
          )}
          {profile.isPending ? (
            <Skeleton className="h-[440px] w-full rounded-lg" />
          ) : (
            <Textarea
              id="capability-content"
              aria-label="Yetkinlik beyanı"
              value={content}
              onChange={(event) => setDraft(event.target.value)}
              // Beyan okunamadıysa alan kilitlidir; yazıp kaydetmek kayıtlı metni silerdi.
              readOnly={!canWrite || profile.isError}
              maxLength={MAX_LENGTH}
              placeholder={
                "12 yıllık kamu BT entegratörüyüz. ISO 9001 ve ISO 27001 belgelerimiz güncel.\n" +
                "45 kişilik yazılım ekibi: Java, .NET, PostgreSQL, Kubernetes.\n" +
                "Referans: 2024, Karaova İl Özel İdaresi veri merkezi taşıma projesi (18 ay)."
              }
              className="min-h-[440px] rounded-lg p-5 text-[15.5px] leading-[1.65]"
              aria-describedby="capability-help"
            />
          )}
          <div
            id="capability-help"
            className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-2"
          >
            <p>
              {!profile.isError && `${formatNumber(trimmed.length)} karakter`}
              {tooShort && "; uygunluk değerlendirmesi için kısa görünüyor"}
            </p>
            {dirty ? (
              <p className="font-semibold text-warning">Kaydedilmemiş değişiklik var</p>
            ) : (
              defined && <p>Kayıtlı</p>
            )}
          </div>
        </section>

        <aside className="flex flex-col gap-3">
          <div className="rounded-lg bg-brand-weak px-5 py-[18px]">
            <h2 className="text-lg font-semibold">İyi bir beyanda neler var</h2>
            <ul className="mt-2.5 flex flex-col gap-2">
              {CHECKLIST.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Check
                    aria-hidden
                    className="mt-[3px] size-[15px] shrink-0 text-brand"
                    strokeWidth={2.4}
                  />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg bg-surface-2 px-5 py-[18px]">
            <h2 className="text-lg font-semibold">Ne zaman etkili olur</h2>
            <p className="mt-1 text-ink-2">
              Uygunluk, belge işlenirken kayıtlı olan beyana göre değerlendirilir. Daha önce
              işlenmiş belgeler, sonradan yazılan beyanla yeniden değerlendirilmez.
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
