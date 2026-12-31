"use client";

import { useQuery } from "@tanstack/react-query";

import { PageHeader } from "@/components/shell/page-header";
import { NewTenderDialog } from "@/components/tenders/new-tender-dialog";
import { TenderListView } from "@/components/tenders/tender-list-view";
import { api } from "@/lib/api";
import { userMessage } from "@/lib/errors";

export default function TendersPage() {
  const tenders = useQuery({
    queryKey: ["tenders"],
    refetchInterval: (query) =>
      query.state.data?.some((tender) => tender.status === "analyzing") === true ? 15_000 : false,
    queryFn: async () => {
      // 401'de girişe yönlendirme `lib/api.ts`te, tüm uçlar için.
      const { data, error } = await api.GET("/api/v1/tenders");
      if (error !== undefined) throw new Error("İhaleler yüklenemedi.");
      return data;
    },
  });

  return (
    <>
      <PageHeader
        title="İhalelerim"
        description="Şartnameyi yükleyin; gereksinim, belge, risk ve takvim analizi kaynağıyla birlikte çıksın."
        actions={<NewTenderDialog />}
      />
      <TenderListView
        tenders={tenders.data ?? []}
        state={tenders.data !== undefined ? "ready" : tenders.isPending ? "loading" : "error"}
        errorMessage={tenders.error === null ? undefined : userMessage(tenders.error)}
        onRetry={() => void tenders.refetch()}
        newTenderAction={<NewTenderDialog />}
      />
    </>
  );
}
