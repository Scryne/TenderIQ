"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { ExportDialog } from "@/components/review/export-dialog";
import { useFindingReview } from "@/components/review/use-finding-review";
import { PanelView, type FocusTender, type PanelData } from "@/components/panel/panel-view";
import { NewTenderDialog } from "@/components/tenders/new-tender-dialog";
import { api } from "@/lib/api";
import { userMessage } from "@/lib/errors";
import { daysUntil, parseDay } from "@/lib/format";
import { useTenderOverviews, type TenderOverview } from "@/lib/overview";
import { useCanWrite, useMe } from "@/lib/session";
import { useDocumentPdf } from "@/lib/use-document-pdf";
import { useNow } from "@/lib/use-now";
import { useTenderFindings } from "@/lib/use-tender-findings";

/** Panel süsü için indirilecek en büyük dosya; üstünde boş sayfa çizilir. */
const MAX_STACK_BYTES = 8 * 1024 * 1024;

/** Öne çıkan ihale: incelemeye hazır olanlardan teklif günü en yakını, yoksa en yenisi. */
function pickFocus(
  overviews: TenderOverview[],
  ready: Set<string>,
  now: Date,
): TenderOverview | undefined {
  const candidates = overviews.filter((item) => ready.has(item.id));
  const upcoming = candidates
    .filter((item) => item.deadline?.due_date != null)
    .map((item) => ({ item, days: daysUntil(parseDay(item.deadline!.due_date!), now) }))
    .filter(({ days }) => days >= 0)
    .sort((a, b) => a.days - b.days);
  return upcoming[0]?.item ?? candidates[0];
}

export default function PanelPage() {
  const now = useNow();
  const me = useMe();
  const canWrite = useCanWrite();

  const panel = useQuery({
    queryKey: ["panel"],
    // Panel "bittiğinde burada belirir" der; süren analiz varken kendisi tazelenir.
    refetchInterval: (query) => ((query.state.data?.tenders.analyzing ?? 0) > 0 ? 15_000 : false),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/panel");
      if (error !== undefined) throw new Error("Panel verisi yüklenemedi.");
      return data;
    },
  });
  const tenders = useQuery({
    queryKey: ["tenders"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/tenders");
      if (error !== undefined) throw new Error("İhaleler yüklenemedi.");
      return data;
    },
  });
  const overviews = useTenderOverviews();

  const focusOverview = useMemo(
    () =>
      pickFocus(
        overviews.data ?? [],
        new Set(
          (tenders.data ?? []).filter((item) => item.status === "review_ready").map((item) => item.id),
        ),
        now,
      ),
    [overviews.data, tenders.data, now],
  );
  const focusId = focusOverview?.id ?? null;
  const findings = useTenderFindings(focusId);
  const documents = useQuery({
    queryKey: ["documents", focusId],
    enabled: focusId !== null,
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/tenders/{tender_id}/documents", {
        params: { path: { tender_id: focusId ?? "" } },
      });
      if (error !== undefined) throw new Error("Dokümanlar yüklenemedi.");
      return data;
    },
  });

  // Yığında en çok eleme riski taşıyan belge durur; eşitlikte ilk PDF.
  const pdf = (documents.data ?? [])
    .filter((item) => item.content_type === "application/pdf" && item.status === "uploaded")
    .map((item) => ({
      ...item,
      weight: findings.items.filter((found) => found.finding.document_id === item.id).length,
    }))
    .sort((a, b) => b.weight - a.weight)[0];
  const file = useDocumentPdf(
    pdf?.id ?? null,
    !findings.isPending && (pdf?.size_bytes ?? Number.POSITIVE_INFINITY) <= MAX_STACK_BYTES,
  );

  const { act } = useFindingReview(focusId ?? "");

  const focus: FocusTender | null =
    focusOverview === undefined
      ? null
      : {
          id: focusOverview.id,
          title: tenders.data?.find((item) => item.id === focusOverview.id)?.title ?? "İhale",
          overview: focusOverview,
          findings: findings.items,
          findingsPending: findings.isPending,
          findingsFailed: findings.failed.length > 0,
          onRetryFindings: findings.retry,
          pdfDocumentId: pdf?.id ?? null,
          pdf: file.data ?? null,
        };

  const body = panel.data;
  const data: PanelData | null =
    body === undefined
      ? null
      : {
          totalTenders: body.tenders.total,
          reviewReady: body.tenders.review_ready,
          analyzing: body.tenders.analyzing,
          decided: (overviews.data ?? []).reduce((sum, item) => sum + item.decided_count, 0),
          findings: (overviews.data ?? []).reduce((sum, item) => sum + item.finding_count, 0),
          quota: [
            { label: "Doküman", used: body.documents.used, limit: body.documents.limit },
            { label: "Sayfa", used: body.pages.used, limit: body.pages.limit },
          ],
          periodEnd: body.period_end,
          deadlines: body.deadlines.map((item) => ({
            id: item.id,
            tenderId: item.tender_id,
            tenderTitle: item.tender_title,
            label: item.label,
            valueText: item.value_text,
            // Sunucu ayrıştırıp sıraladı; metin burada yeniden ayrıştırılmaz.
            date: item.due_date === null ? null : parseDay(item.due_date),
            page: item.page,
            section: item.section,
          })),
          exposures: body.exposures.map((item) => ({
            id: item.id,
            tenderId: item.tender_id,
            tenderTitle: item.tender_title,
            text: item.text,
            source: item.source,
            status: item.review_status,
            page: item.page,
            section: item.section,
          })),
          exposuresTotal: body.exposures_total,
          exposureTenders: body.exposure_tenders,
          incompleteTenders: body.incomplete_tenders,
          unassessedTenders: body.unassessed_tenders,
          inProgress: body.in_progress.map((item) => ({ id: item.id, title: item.title })),
        };

  return (
    <PanelView
      firstName={me.data?.full_name?.trim().split(/\s+/)[0] ?? null}
      data={data}
      focus={focus}
      state={data !== null ? "ready" : panel.isPending ? "loading" : "error"}
      errorMessage={panel.error === null ? undefined : userMessage(panel.error)}
      onRetry={() => void panel.refetch()}
      newTenderAction={<NewTenderDialog />}
      reportAction={
        canWrite && focus !== null ? <ExportDialog tenderId={focus.id} variant="raised" /> : undefined
      }
      approvingId={act.isPending ? act.variables.id : null}
      onApprove={
        canWrite
          ? (item) =>
              act.mutate({
                category: item.source === "risk" ? "risks" : "compliance",
                id: item.id,
                action: "approve",
              })
          : undefined
      }
    />
  );
}
