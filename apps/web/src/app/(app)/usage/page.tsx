"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { toast } from "sonner";

import { AdminUsageCard } from "@/components/billing/admin-usage-card";
import { PaymentEventsCard } from "@/components/billing/payment-events";
import { SubscriptionCard } from "@/components/billing/subscription-card";
import { PLANS_ANCHOR, UsageSummary } from "@/components/billing/usage-summary";
import { PageHeader, SectionHeader } from "@/components/shell/page-header";
import { CardGridSkeleton, ErrorState } from "@/components/states";
import { StatusPill } from "@/components/status-pill";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { formatCurrency, formatDate, formatNumber } from "@/lib/format";
import { salesMailto } from "@/lib/sales";
import { SUBSCRIPTION_STATUS } from "@/lib/tenders";
import { cn } from "@/lib/utils";
import { paymentPageUrl } from "@/lib/checkout";
import { apiErrorMessage, userMessage } from "@/lib/errors";

function limitText(limit: number | null): string {
  return limit === null ? "Sınırsız" : `Ayda ${formatNumber(limit)}`;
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
  // Bekleyen iptalde teknik durum ACTIVE kalır; rozet yine de iptali söyler, yoksa
  // hemen altındaki "dönem sonunda sona erecek" cümlesiyle çelişir.
  const status =
    subscription.data?.cancel_at_period_end === true
      ? { label: "Dönem sonunda bitiyor", tone: "warning" as const }
      : usage.data === undefined
        ? undefined
        : SUBSCRIPTION_STATUS[usage.data.status];

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-4">
      <PageHeader
        title="Kullanım ve abonelik"
        description="Bu dönemki analiz bütçenizi, kotanızı ve depolama alanınızı görün; planınızı yönetin."
        meta={status !== undefined && <StatusPill tone={status.tone} label={status.label} />}
        className="mb-0"
      />

      <UsageSummary isAdmin={isAdmin} />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.1fr)]">
        <SubscriptionCard isAdmin={isAdmin} />

        <section aria-labelledby={PLANS_ANCHOR} className="min-w-0">
          <SectionHeader
            id={PLANS_ANCHOR}
            title="Planlar"
            description={
              isAdmin
                ? "Yükseltme anında geçerli olur; düşürme, ödediğiniz dönemin sonunda uygulanır."
                : me.data === undefined
                  ? undefined
                  : "Plan değişikliği için organizasyon yöneticisiyle görüşün."
            }
          />
          {plans.isPending && <CardGridSkeleton count={3} height={250} />}
          {plans.isError && (
            <ErrorState
              title="Planlar alınamadı"
              description={userMessage(plans.error)}
              onRetry={() => void plans.refetch()}
              compact
            />
          )}
          {plans.data !== undefined && (
            <ul className="grid items-stretch gap-3 sm:grid-cols-3">
              {plans.data.map((plan) => (
                <li
                  key={plan.tier}
                  className={cn(
                    "flex flex-col rounded-lg p-5",
                    plan.is_current ? "bg-brand-weak" : "bg-surface-2",
                  )}
                >
                  <h3 className="flex flex-wrap items-center justify-between gap-2 text-lg font-semibold">
                    {plan.display_name}
                    {plan.is_current && <Badge tone="ink">Mevcut</Badge>}
                  </h3>
                  <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5">
                    <span className="text-2xl font-medium">
                      {formatPrice(plan.tier, plan.monthly_price_try)}
                    </span>
                    {plan.tier !== "enterprise" && <span className="text-sm text-ink-2">ayda</span>}
                  </p>
                  <ul className="mt-4 mb-5 flex flex-1 flex-col gap-2">
                    {[
                      `${limitText(plan.documents_per_month)} doküman`,
                      `${limitText(plan.pages_per_month)} sayfa`,
                      "Word ve Excel raporu",
                    ].map((feature) => (
                      <li key={feature} className="flex items-start gap-2">
                        <Check
                          aria-hidden
                          className="mt-[3px] size-[15px] shrink-0 text-brand"
                          strokeWidth={2.4}
                        />
                        {feature}
                      </li>
                    ))}
                  </ul>
                  {plan.is_current ? (
                    <p className="flex h-[38px] items-center text-ink-2">Mevcut planınız</p>
                  ) : plan.tier === subscription.data?.pending_plan ? (
                    // Geri alma abonelik kartında, kararın yazıldığı yerde durur.
                    <p className="text-sm text-ink-2">Dönem sonunda bu plana geçilecek</p>
                  ) : plan.tier === "enterprise" ? (
                    <Button variant="raised" className="w-full" asChild>
                      <a href={salesMailto("Kurumsal plan")}>
                        Satışla görüşün
                      </a>
                    </Button>
                  ) : !isAdmin ? (
                    <p className="text-sm text-ink-2">
                      Plan değişikliği yönetici yetkisi gerektirir
                    </p>
                  ) : subscription.data?.cancel_at_period_end === true ? (
                    // Sunucu bekleyen iptalin üstüne plan değişimi yazmaz (409);
                    // düğme yerine ne yapılacağı söylenir.
                    <p className="text-sm text-ink-2">Plan değiştirmek için önce iptali geri alın</p>
                  ) : (
                    <Button
                      variant="raised"
                      className="w-full"
                      loading={checkout.isPending && checkout.variables === plan.tier}
                      disabled={checkout.isPending}
                      onClick={() => checkout.mutate(plan.tier)}
                    >
                      Bu plana geç
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Rolü sunucu belirler (uçlar üyeye 403 verir); koşul yalnız gürültüyü azaltır. */}
      {isAdmin && (
        <>
          <PaymentEventsCard />
          <AdminUsageCard />
        </>
      )}
    </div>
  );
}
