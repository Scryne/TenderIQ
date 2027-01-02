"use client";

/**
 * Yönetici teşhisi: üstteki harcama sayısına ne kadar güvenilebileceği.
 *
 * Tutarı hesaplanamayan çağrı harcamaya girmez; tavan olduğundan gevşek davranır
 * ve kalan bütçe büyük görünür. Sıfırdan farklıysa uyarıya dönüşür.
 */

import type { components } from "@tenderiq/api-client";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { Notice } from "@/components/notice";
import { InlineError } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { userMessage } from "@/lib/errors";
import { formatCurrencyPrecise, formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

export function AdminUsageCard() {
  const diagnostics = useQuery({
    queryKey: ["usage-admin"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/usage/admin");
      if (error !== undefined) throw new Error("Teşhis bilgisi alınamadı.");
      return data;
    },
  });

  return (
    <Card>
      <CardHeader>
        <div className="min-w-0">
          <CardTitle as="h2">Yönetici teşhisi</CardTitle>
          <CardDescription>
            {diagnostics.data === undefined
              ? "Yukarıdaki harcama sayısına ne kadar güvenilebileceğini bu değerler söyler."
              : `${formatDate(diagnostics.data.period_start)} ile ${formatDate(diagnostics.data.period_end)} arası. Yukarıdaki harcama sayısına ne kadar güvenilebileceğini bu değerler söyler.`}
          </CardDescription>
        </div>
        <Badge tone="outline">Yalnız yönetici</Badge>
      </CardHeader>

      <CardContent className="pt-4">
        {diagnostics.isPending && (
          <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-5" aria-busy>
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i}>
                <Skeleton className="h-2.5 w-24" />
                <Skeleton className="mt-2.5 h-5 w-20" />
              </div>
            ))}
          </div>
        )}

        {diagnostics.isError && (
          <InlineError
            message={userMessage(diagnostics.error)}
            onRetry={() => void diagnostics.refetch()}
          />
        )}

        {diagnostics.data !== undefined && (
          <div className="flex flex-col gap-5">
            <AdminNotices data={diagnostics.data} />

            <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-5">
              <Stat term="Dönem harcaması">{formatCurrencyPrecise(diagnostics.data.spent_try)}</Stat>
              <Stat term="Ayrılan (süren işler)">
                {formatCurrencyPrecise(diagnostics.data.reserved_try)}
              </Stat>
              <Stat term="Tavan">
                {diagnostics.data.limit_try === null
                  ? "Sınırsız"
                  : formatCurrencyPrecise(diagnostics.data.limit_try)}
              </Stat>
              <Stat term="LLM çağrısı">{formatNumber(diagnostics.data.calls)}</Stat>
              <Stat
                term="Tutarı hesaplanamayan"
                tone={diagnostics.data.unpriced_calls > 0 ? "warning" : "ink"}
              >
                {formatNumber(diagnostics.data.unpriced_calls)}
              </Stat>
            </dl>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

type Diagnostics = components["schemas"]["AdminUsageResponse"];

/** Her uyarı ne olduğunu, sonucunu ve kimin düzelteceğini söyler. */
function AdminNotices({ data }: { data: Diagnostics }) {
  const notices: ReactNode[] = [];

  if (data.fx_rate_missing) {
    notices.push(
      <Notice key="fx-missing" tone="danger">
        Döviz kuru tanımlı değil. Her çağrı 0 TL olarak kaydediliyor, harcama toplamı sıfır
        kalıyor ve <strong className="font-medium text-ink-1">bütçe tavanı fiilen
        uygulanmıyor</strong>.{" "}
        {data.unpriced_calls > 0 &&
          `Bu dönemdeki ${formatNumber(data.unpriced_calls)} çağrının tutarı bu yüzden hesaplanamadı. `}
        Kuru sistem yöneticisi tanımlar.
      </Notice>,
    );
  } else if (data.fx_rate_stale) {
    notices.push(
      <Notice key="fx-stale" tone="warning">
        {data.fx_rate_age_days === null
          ? "Döviz kurunun güncellenme tarihi yazılmamış; ne kadar eski olduğu bilinmiyor."
          : `Döviz kuru ${formatNumber(data.fx_rate_age_days)} gündür güncellenmedi.`}{" "}
        Harcama tutarları güncel kurdan sapabilir; tavan olduğundan gevşek ya da sıkı
        davranır. Kuru sistem yöneticisi günceller.
      </Notice>,
    );
  }

  // Kur eksikken yazılmaz: o durumda ayrı bir arıza değil, kur eksikliğinin sonucudur.
  if (data.unpriced_calls > 0 && !data.fx_rate_missing) {
    notices.push(
      <Notice key="unpriced" tone="warning">
        {formatNumber(data.unpriced_calls)} çağrının tutarı hesaplanamadı (bilinmeyen model ya
        da eksik kur). Bu çağrılar harcama toplamına girmiyor;{" "}
        <strong className="font-medium text-ink-1">tavan olduğundan gevşek davranıyor</strong>{" "}
        ve kalan bütçe gerçekte olduğundan büyük görünüyor.
      </Notice>,
    );
  }

  if (data.unverified_models.length > 0) {
    notices.push(
      <Notice key="unverified" tone="info">
        Fiyatı sağlayıcıya karşı doğrulanmamış model kullanılıyor:{" "}
        <span className="font-semibold">{data.unverified_models.join(", ")}</span>. Bu
        çağrılar harcamaya girer ama tutarları tahminidir.
      </Notice>,
    );
  }

  if (notices.length === 0) return null;
  return <div className="flex flex-col gap-3">{notices}</div>;
}

const STAT_TONE = {
  ink: "text-ink-1",
  warning: "text-warning",
} as const;

function Stat({
  term,
  tone = "ink",
  children,
}: {
  term: string;
  tone?: keyof typeof STAT_TONE;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-ink-2">{term}</dt>
      <dd className={cn("mt-0.5 text-xl font-medium", STAT_TONE[tone])}>{children}</dd>
    </div>
  );
}
