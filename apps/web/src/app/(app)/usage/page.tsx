"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { toast } from "sonner";

import { AdminUsageCard } from "@/components/billing/admin-usage-card";
import { SubscriptionCard } from "@/components/billing/subscription-card";
import { PLANS_ANCHOR, UsageSummary } from "@/components/billing/usage-summary";
import { PageHeader, SectionHeader } from "@/components/shell/page-header";
import { CardGridSkeleton, ErrorState } from "@/components/states";
import { StatusPill } from "@/components/status-pill";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { formatCurrency, formatDate, formatNumber } from "@/lib/format";
import { SUBSCRIPTION_STATUS } from "@/lib/tenders";
import { cn } from "@/lib/utils";
import { paymentPageUrl } from "@/lib/checkout";
import { apiErrorMessage, userMessage } from "@/lib/errors";

/** Plan limiti: sayı mono (§6.5 tabular), "Sınırsız" gövde fontunda (§6.2 mono rolü sayıdır). */
function LimitValue({ limit }: { limit: number | null }) {
  if (limit === null) return <span className="font-medium text-ink-1">Sınırsız</span>;
  return <span className="font-mono text-ink-1">{formatNumber(limit)}</span>;
}

function formatPrice(tier: string, priceTry: number): string {
  if (tier === "enterprise") return "Özel fiyat";
  // 0 TL de tutar olarak yazılır: kart başlığı zaten "Ücretsiz" ve tanıtım
  // sayfasındaki aynı plan "₺0 / ay" gösteriyor.
  return formatCurrency(priceTry);
}

export default function UsagePage() {
  const queryClient = useQueryClient();

  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/auth/me");
      if (error !== undefined) throw new Error("Oturum bilgisi alınamadı.");
      return data;
    },
  });

  const usage = useQuery({
    queryKey: ["usage"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/usage");
      if (error !== undefined) throw new Error("Kullanım bilgisi alınamadı.");
      return data;
    },
  });

  const plans = useQuery({
    queryKey: ["billing-plans"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/billing/plans");
      if (error !== undefined) throw new Error("Planlar alınamadı.");
      return data;
    },
  });

  const subscription = useQuery({
    queryKey: ["subscription"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/billing/subscription");
      if (error !== undefined) throw new Error("Abonelik bilgisi alınamadı.");
      return data;
    },
  });

  const checkout = useMutation({
    mutationFn: async (plan: "free" | "pro" | "enterprise") => {
      const { data, error } = await api.POST("/api/v1/billing/checkout", { body: { plan } });
      if (error !== undefined) {
        throw new Error(apiErrorMessage(error, "Plan değiştirilemedi. Bir kez daha deneyin."));
      }
      return { ...data, plan };
    },
    onSuccess: (result) => {
      if (result.checkout_url != null) {
        const url = paymentPageUrl(result.checkout_url);
        if (url === null) {
          toast.error("Ödeme sayfası açılamadı; planınız değişmedi ve tahsilat yapılmadı.");
          return;
        }
        window.location.href = url;
        return;
      }
      // Düşürme dönem sonunda uygulanır (/sartlar §3): "güncellendi" demek
      // kullanıcıya kotasının hemen değiştiğini düşündürürdü.
      toast.success(
        result.effective_at == null
          ? "Plan güncellendi."
          : `Plan değişikliği ${formatDate(result.effective_at)} tarihinde uygulanacak.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["usage"] });
      void queryClient.invalidateQueries({ queryKey: ["billing-plans"] });
      void queryClient.invalidateQueries({ queryKey: ["subscription"] });
    },
    onError: (error: Error) => toast.error(userMessage(error)),
  });

  const isAdmin = me.data?.role === "admin";
  // Bekleyen iptal, durumun KENDİSİNİ ezer. Abonelik iptal edildiğinde teknik
  // durum ACTIVE kalır (erişim dönem sonuna kadar sürer) — ama sayfanın tepesinde
  // "Etkin" yazarken hemen altında "dönem sonunda sona erecek" demek, kullanıcıyı
  // hangisine inanacağını bilmez hâlde bırakır. Rozet en görünür bilgidir;
  // gerçeği söylemek zorundadır.
  const status =
    subscription.data?.cancel_at_period_end === true
      ? { label: "Dönem sonunda bitiyor", tone: "warning" as const }
      : usage.data === undefined
        ? undefined
        : SUBSCRIPTION_STATUS[usage.data.status];

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Kullanım ve abonelik"
        description="Bu dönemki analiz bütçenizi, kotanızı ve depolama alanınızı görün; planınızı yönetin."
        meta={status !== undefined && <StatusPill tone={status.tone} label={status.label} />}
      />

      {/* Kartlar arası 24px, "Planlar" bölümünden önce 32px (§5.3): bölüm ayrımı
          kart ayrımından büyük olmalı, yoksa üç blok da eşit uzaklıkta durur ve
          hangisinin bir bütün olduğu okunmaz. */}
      <UsageSummary isAdmin={isAdmin} />

      <SubscriptionCard isAdmin={isAdmin} />

      <SectionHeader
        id={PLANS_ANCHOR}
        className="mt-2 mb-3"
        title="Planlar"
        description={
          isAdmin
            ? "Yükseltme anında geçerli olur; düşürme, ödediğiniz dönemin sonunda uygulanır."
            : "Plan değişikliği için organizasyon yöneticisiyle görüşün."
        }
      />

      {plans.isPending && <CardGridSkeleton count={3} height={260} />}
      {plans.isError && (
        <ErrorState
          title="Planlar alınamadı"
          description={plans.error.message}
          onRetry={() => void plans.refetch()}
          compact
        />
      )}

      {plans.data !== undefined && (
        <div className="grid items-stretch gap-4 sm:grid-cols-3">
          {plans.data.map((plan) => (
            <Card
              key={plan.tier}
              className={cn(
                "justify-between",
                plan.is_current && "border-accent ring-1 ring-accent",
              )}
            >
              <div>
                <CardHeader className="block">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>{plan.display_name}</CardTitle>
                    {plan.is_current && <Badge tone="ink">Mevcut</Badge>}
                  </div>
                  <p className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-display text-2xl font-semibold text-ink-1">
                      {formatPrice(plan.tier, plan.monthly_price_try)}
                    </span>
                    {plan.tier !== "enterprise" && (
                      <span className="text-sm text-ink-3">/ ay</span>
                    )}
                  </p>
                </CardHeader>
                <CardContent className="pt-4">
                  <ul className="flex flex-col gap-2.5 text-sm text-ink-2">
                    <li className="flex items-start gap-2">
                      <Check
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-success"
                        strokeWidth={2.25}
                      />
                      <span>
                        <LimitValue limit={plan.documents_per_month} />{" "}
                        doküman / ay
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-success"
                        strokeWidth={2.25}
                      />
                      <span>
                        <LimitValue limit={plan.pages_per_month} />{" "}
                        sayfa / ay
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-success"
                        strokeWidth={2.25}
                      />
                      <span>Kaynağa bağlı bulgular · Word ve Excel çıktısı</span>
                    </li>
                  </ul>
                </CardContent>
              </div>
              <CardContent className="pt-0">
                {plan.is_current ? (
                  <Button variant="secondary" className="w-full" disabled>
                    Mevcut planınız
                  </Button>
                ) : plan.tier === subscription.data?.pending_plan ? (
                  // Sunucu bu geçişi zaten planladı; aynı butonu tekrar sunmak
                  // "uygulanmadı mı?" sorusunu doğurur. Geri alma abonelik
                  // kartında, kararın gösterildiği yerde duruyor.
                  <p className="text-center text-xs text-ink-3">
                    Dönem sonunda bu plana geçilecek
                  </p>
                ) : plan.tier === "enterprise" ? (
                  <Button variant="secondary" className="w-full" asChild>
                    <a href="mailto:satis@tenderiq.local?subject=Kurumsal%20plan">
                      Satışla görüşün
                    </a>
                  </Button>
                ) : !isAdmin ? (
                  <p className="text-center text-xs text-ink-3">
                    Plan değişikliği yönetici yetkisi gerektirir
                  </p>
                ) : subscription.data?.cancel_at_period_end === true ? (
                  // Sunucu bekleyen iptalin üstüne plan değişimi yazmıyor
                  // (çakışan iki niyet). Butonu bırakıp 409 aldırmak yerine
                  // ne yapılacağını söylüyoruz — BRIEF: "devre dışı buton değil,
                  // nedenini söyleyen metin".
                  <p className="text-center text-xs text-ink-3">
                    Plan değiştirmek için önce iptali geri alın
                  </p>
                ) : (
                  <Button
                    variant="secondary"
                    className="w-full"
                    loading={checkout.isPending}
                    onClick={() => checkout.mutate(plan.tier)}
                  >
                    Bu plana geç
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Teşhis en altta: yöneticinin de ilk sorusu "kotam bitiyor mu"dur.
          Rolü sunucu belirliyor (`/usage/admin` 403 verir); buradaki koşul
          yalnız üyeye gereksiz gürültü göstermemek için. */}
      {isAdmin && (
        <div className="mt-8">
          <AdminUsageCard />
        </div>
      )}
    </div>
  );
}
