"use client";

/**
 * Dönem kullanımı ve depolama.
 *
 * Doküman ve sayfa kotaları bütçeden türetilir (plans.py) ve bütçe önce dolar;
 * bu yüzden bütçe büyük, kotalar yanında küçüktür. Depolama ayrı karttadır:
 * dönemsel değil, yalnız dosya silinince azalır.
 */

import { useQuery } from "@tanstack/react-query";
import { Gauge } from "lucide-react";
import Link from "next/link";

import { BudgetMeter, Meter } from "@/components/metric";
import { Notice } from "@/components/notice";
import { EmptyState, InlineError } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { userMessage } from "@/lib/errors";
import {
  formatBytes,
  formatCurrencyPrecise,
  formatDate,
  formatNumber,
  splitCurrency,
} from "@/lib/format";

/** Planlar bölümünün çapası — bütçe dolduğunda çıkış yolu oraya gider. */
export const PLANS_ANCHOR = "planlar";

function formatLimitBytes(limit: number | null): string {
  return limit === null ? "sınırsız" : formatBytes(limit);
}

function formatLimitCount(limit: number | null): string {
  return limit === null ? "sınırsız" : formatNumber(limit);
}

export function UsageSummary({ isAdmin }: { isAdmin: boolean }) {
  const usage = useQuery({
    queryKey: ["usage"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/usage");
      if (error !== undefined) throw new Error("Kullanım bilgisi alınamadı.");
      return data;
    },
  });

  if (usage.isPending) return <UsageSummarySkeleton />;

  if (usage.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle as="h2">Bu dönem</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <InlineError message={userMessage(usage.error)} onRetry={() => void usage.refetch()} />
        </CardContent>
      </Card>
    );
  }

  const { budget, storage, documents, pages } = usage.data;
  const periodLine = `${formatDate(usage.data.period_start)} ile ${formatDate(usage.data.period_end)} arası`;
  const resetsOn = formatDate(usage.data.period_end);

  // Tavan dolunca sunucu yeni işi reddeder; "az kaldı" ile "durdu" ayrı söylenir.
  const budgetFull = budget.remaining_try !== null && budget.remaining_try <= 0;
  const budgetNear = budget.soft_exceeded && !budgetFull;
  const budgetTone = budgetFull ? "danger" : budgetNear ? "warning" : "ink";

  // İlk kullanımda dört boş çubuk yerine ne kadar hak olduğu söylenir.
  const firstUse =
    budget.spent_try === 0 &&
    budget.reserved_try === 0 &&
    documents.used === 0 &&
    pages.used === 0 &&
    storage.used_bytes === 0;

  if (firstUse) {
    return (
      <Card>
        <CardHeader>
          <div className="min-w-0">
            <CardTitle as="h2">Bu dönem</CardTitle>
            <CardDescription>{periodLine}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          <EmptyState
            compact
            icon={Gauge}
            title="Bu dönemde henüz analiz yapılmadı"
            description={`${usage.data.plan_name} planınızda bu dönem ${formatLimitCount(documents.limit)} doküman ve ${formatLimitCount(pages.limit)} sayfa hakkınız var; analiz bütçesi ${budget.limit_try === null ? "sınırsız" : formatCurrencyPrecise(budget.limit_try)}. Hakkınız ${resetsOn} tarihinde yenilenir.`}
            action={
              <Button asChild>
                <Link href="/tenders">İhalelere git</Link>
              </Button>
            }
          />
          <p className="mt-4 text-sm text-ink-2">
            Depolama kotası {formatLimitBytes(storage.limit_bytes)}; dönem sonunda sıfırlanmaz.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="min-w-0">
            <CardTitle as="h2">Bu dönem</CardTitle>
            <CardDescription>{periodLine}; dönem bitiminde sıfırlanır</CardDescription>
          </div>
        </CardHeader>

        <CardContent className="grid items-start gap-x-10 gap-y-5 pt-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          {budgetFull && (
            <Notice
              className="lg:col-span-2"
              tone="danger"
              action={
                isAdmin ? (
                  <Button size="sm" asChild>
                    <Link href={`#${PLANS_ANCHOR}`}>Planları gör</Link>
                  </Button>
                ) : undefined
              }
            >
              Bu dönemin analiz bütçesi doldu. <strong className="font-medium text-ink-1">Yeni
              analiz başlatılamıyor</strong>; süren işler tamamlanır ve mevcut bulgularınız
              erişilebilir kalır. Bütçe {resetsOn} tarihinde sıfırlanır.{" "}
              {isAdmin
                ? "Beklemek istemiyorsanız planı yükseltebilirsiniz."
                : "Daha önce devam etmek için organizasyon yöneticinizden plan yükseltmesini isteyin."}
            </Notice>
          )}

          {budgetNear && (
            <Notice tone="warning" className="lg:col-span-2">
              Dönem bütçesinin büyük bölümü kullanıldı. Bütçe dolduğunda yeni analiz
              başlatılamaz; {resetsOn} tarihinde sıfırlanır.
            </Notice>
          )}

          <div className="min-w-0">
          <BudgetMeter
            label="Analiz bütçesi"
            spent={budget.spent_try}
            reserved={budget.reserved_try}
            limit={budget.limit_try}
            remaining={budget.remaining_try}
            tone={budgetTone}
            formatValue={formatCurrencyPrecise}
            splitValue={splitCurrency}
          />

          {budget.reserved_try > 0 && (
            <p className="mt-3 max-w-[68ch] text-sm text-ink-2">
              Ayrılan tutar süren analizler için bekletiliyor, henüz harcanmadı. İş bitince
              serbest kalır ve yerine gerçek maliyeti yazılır.
            </p>
          )}
          </div>

          <div className="flex min-w-0 flex-col gap-4 max-lg:border-t max-lg:border-border max-lg:pt-5">
            <Meter
              label="Doküman"
              used={documents.used}
              limit={documents.limit}
              formatValue={formatNumber}
              noteNear="Doküman kotasının %80'i kullanıldı."
              noteFull="Doküman kotası doldu. Dönem başında yenilenir; beklemek istemiyorsanız planı yükseltin."
            />
            <Meter
              label="Sayfa"
              used={pages.used}
              limit={pages.limit}
              formatValue={formatNumber}
              noteNear="Sayfa kotasının %80'i kullanıldı."
              noteFull="Sayfa kotası doldu. Tek bir uzun şartname bu kotayı tek başına bitirebilir; dönem başında yenilenir."
            />
            <p className="max-w-[68ch] text-sm text-ink-2">
              Doküman ve sayfa kotası bir üst sınırdır; bir analizi fiilen durduran şey
              yukarıdaki bütçedir. Uzun bir şartname, kısa dokümanlardan çok daha fazla
              bütçe harcar.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="min-w-0">
            <CardTitle as="h2">Depolama</CardTitle>
            <CardDescription>
              Dönemden bağımsızdır: ay başında sıfırlanmaz, dosya sildikçe azalır.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          <Meter
            label="Kullanılan alan"
            used={storage.used_bytes}
            limit={storage.limit_bytes}
            formatValue={formatBytes}
            noteFull="Depolama alanı doldu. Yeni dosya yüklemek için eski dokümanları silin ya da planı yükseltin."
            noteNear="Depolama alanının %80'i kullanıldı."
          />
        </CardContent>
      </Card>
    </>
  );
}

/** İskelet, yüklenen içeriğin biçimini korur; sayfa zıplamaz. */
function UsageSummarySkeleton() {
  return (
    <>
      <Card aria-busy>
        <CardHeader>
          <div className="min-w-0">
            <CardTitle as="h2">Bu dönem</CardTitle>
            <Skeleton className="mt-2 h-4 w-64" />
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-5 pt-4">
          <div>
            <Skeleton className="h-2.5 w-28" />
            <Skeleton className="mt-3 h-8 w-40" />
            <Skeleton className="mt-3 h-2 w-full rounded-full" />
            <div className="mt-3 flex gap-5">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
          <div className="flex flex-col gap-4 border-t border-border pt-5">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        </CardContent>
      </Card>
      <Card aria-busy>
        <CardHeader>
          <CardTitle as="h2">Depolama</CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <Skeleton className="h-8 w-full" />
        </CardContent>
      </Card>
    </>
  );
}
