"use client";

import { useQuery } from "@tanstack/react-query";
import type { components } from "@tenderiq/api-client";
import Link from "next/link";

import { Notice } from "@/components/notice";
import { InlineError } from "@/components/states";
import { api } from "@/lib/api";

export type TenderAnalysis = components["schemas"]["TenderAnalysisResponse"];

/** Analizin neyi kapsadığı: işlenemeyen belge, süren iş, gizlenen bulgu. */
export function useTenderAnalysis(tenderId: string) {
  return useQuery({
    queryKey: ["analysis", tenderId],
    // Süren belge varken özet tazelenir; bitince yoklama durur.
    refetchInterval: (query) =>
      query.state.data?.documents.some(isRunning) === true ? 10_000 : false,
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/tenders/{tender_id}/analysis", {
        params: { path: { tender_id: tenderId } },
      });
      if (error !== undefined) throw new Error("Analizin kapsamı alınamadı.");
      return data;
    },
  });
}

function isRunning(document: TenderAnalysis["documents"][number]): boolean {
  return document.job_status !== "review_ready" && document.job_status !== "failed";
}

/**
 * "Listede yok" ile "bakılamadı" arasındaki farkı söyler.
 *
 * Bulgu listeleri yalnız çıkarılanı gösterir; işlenemeyen bir belge listede
 * sessizce eksik kalır ve "bu ihalede risk yok" diye okunur.
 */
export function AnalysisNotice({ tenderId, className }: { tenderId: string; className?: string }) {
  const analysis = useTenderAnalysis(tenderId);

  if (analysis.isError) {
    return (
      <InlineError
        className={className}
        message="Analizin eksiksiz olup olmadığı doğrulanamadı."
        onRetry={() => void analysis.refetch()}
      />
    );
  }
  if (analysis.data === undefined || analysis.data.complete) return null;

  const failed = analysis.data.documents.filter((item) => item.job_status === "failed");
  const running = analysis.data.documents.filter(isRunning);
  const hidden = analysis.data.documents.reduce((sum, item) => sum + item.unverified_findings, 0);

  return (
    <Notice tone="warning" className={className}>
      <strong className="font-medium text-ink-1">Analiz eksiksiz değil.</strong>{" "}
      {failed.length > 0 && (
        <>
          İşlenemeyen belge: {failed.map((item) => item.filename).join(", ")}. Bu belgenin
          maddeleri aşağıda yer almaz;{" "}
          <Link href={`/tenders/${tenderId}`} className="underline underline-offset-4">
            nedenini görüp yeniden deneyin
          </Link>
          .{" "}
        </>
      )}
      {running.length > 0 && (
        <>Henüz işlenen belge: {running.map((item) => item.filename).join(", ")}. </>
      )}
      {hidden > 0 && (
        <>
          {hidden} bulgu şartnamede kaynağına bağlanamadığı için listelenmiyor; ilgili bölümleri
          elle kontrol edin.
        </>
      )}
    </Notice>
  );
}
