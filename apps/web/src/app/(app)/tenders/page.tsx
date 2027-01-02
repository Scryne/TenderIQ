"use client";

import { useQuery } from "@tanstack/react-query";
import { FilePlus2 } from "lucide-react";
import { useSearchParams } from "next/navigation";

import { PageHeader } from "@/components/shell/page-header";
import { InlineError } from "@/components/states";
import { DeletedTenders } from "@/components/tenders/deleted-tenders";
import { NewTenderDialog } from "@/components/tenders/new-tender-dialog";
import { TenderListView } from "@/components/tenders/tender-list-view";
import { api } from "@/lib/api";
import { userMessage } from "@/lib/errors";
import { formatNumber } from "@/lib/format";
import { useTenderOverviews } from "@/lib/overview";
import { useCanWrite } from "@/lib/session";

export default function TendersPage() {
  const search = useSearchParams().get("ara");
  const canWrite = useCanWrite();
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
  const overviews = useTenderOverviews();
  const byId = new Map(overviews.data?.map((item) => [item.id, item]));
  const ready = tenders.data?.filter((tender) => tender.status === "review_ready").length ?? 0;

  return (
    <>
      <PageHeader
        title="İhalelerim"
        description={
          ready > 0
            ? `${formatNumber(ready)} ihale incelemeye hazır.`
            : "Şartnameyi yükleyin; gereksinim, belge, risk ve takvim kaynağıyla birlikte çıksın."
        }
        actions={<NewTenderDialog />}
      />
      <div className="flex flex-col gap-3">
        {overviews.isError && (
          <InlineError
            message="İhalelerin belge ve karar sayıları alınamadı."
            onRetry={() => void overviews.refetch()}
          />
        )}
        <TenderListView
          // Menüdeki arama bağlantısı aynı sayfadayken de arama alanını yeniler.
          key={search ?? ""}
          initialQuery={search ?? ""}
          focusSearch={search !== null}
          tenders={(tenders.data ?? []).map((tender) => ({
            ...tender,
            overview: byId.get(tender.id),
          }))}
          state={tenders.data !== undefined ? "ready" : tenders.isPending ? "loading" : "error"}
          errorMessage={tenders.error === null ? undefined : userMessage(tenders.error)}
          onRetry={() => void tenders.refetch()}
          newTenderAction={<NewTenderDialog />}
          uploadAction={
            canWrite ? (
              <NewTenderDialog>
                <button
                  type="button"
                  className="flex w-full items-center gap-4 rounded-lg border-[1.5px] border-dashed border-border-strong px-6 py-5 text-left text-ink-2 transition-colors hover:border-brand hover:bg-brand-weak"
                >
                  <FilePlus2 aria-hidden className="size-5 shrink-0" strokeWidth={1.7} />
                  <span>
                    <span className="block text-lg font-semibold text-ink-1">
                      Yeni şartname yükleyin
                    </span>
                    PDF, Word ya da Excel. Taranmış belge de olur, en çok 100 MB.
                  </span>
                </button>
              </NewTenderDialog>
            ) : undefined
          }
        />
        <DeletedTenders />
      </div>
    </>
  );
}
