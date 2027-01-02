"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileQuestion } from "lucide-react";
import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/states";
import { DeleteDocumentDialog } from "@/components/tenders/delete-document-dialog";
import { AnalysisNotice } from "@/components/tenders/analysis-notice";
import { DeleteTenderDialog } from "@/components/tenders/delete-tender-dialog";
import { Button } from "@/components/ui/button";
import {
  SideNote,
  TenderDetailView,
  UploadCard,
  type DocumentRow,
} from "@/components/tenders/tender-detail-view";
import { api } from "@/lib/api";
import { useTenderOverviews } from "@/lib/overview";
import { useTenderStream } from "@/lib/tender-stream";
import { apiErrorMessage, userMessage } from "@/lib/errors";
import { useCanWrite } from "@/lib/session";

const EXTENSION_CONTENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

function resolveContentType(file: File): string {
  // Uzantı önce: tarayıcının `file.type` değeri işletim sistemi kaydından gelir ve
  // Office kurulu olmayan makinede yanlış ya da boş olabilir.
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_CONTENT_TYPES[extension] ?? "application/octet-stream";
}

/** Sunucudaki tavanla aynı (`MAX_UPLOAD_SIZE_BYTES`); 100 MB'ı yükledikten sonra değil önce söyler. */
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

export default function TenderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: tenderId } = use(params);
  const queryClient = useQueryClient();
  const canWrite = useCanWrite();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<string>("technical");
  const { snapshot, connected } = useTenderStream(tenderId);
  const overview = useTenderOverviews().data?.find((item) => item.id === tenderId);
  // Canlı akışın sıradaki karesi gelene kadar silinen belge listede kalmasın.
  const [deletedIds, setDeletedIds] = useState<string[]>([]);

  const tender = useQuery({
    queryKey: ["tender", tenderId],
    queryFn: async () => {
      const { data, error, response } = await api.GET("/api/v1/tenders/{tender_id}", {
        params: { path: { tender_id: tenderId } },
      });
      // Yok (ya da başka kiracının): "yeniden dene" anlamsız, ayrı durum gösterilir.
      if (response.status === 404) return null;
      if (error !== undefined) throw new Error("İhale yüklenemedi.");
      return data;
    },
  });

  // İlk boya için REST listesi; canlı güncellemeler SSE snapshot'ından gelir.
  const documents = useQuery({
    queryKey: ["documents", tenderId],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/tenders/{tender_id}/documents", {
        params: { path: { tender_id: tenderId } },
      });
      if (error !== undefined) throw new Error("Dokümanlar yüklenemedi.");
      return data;
    },
  });

  const retryJob = useMutation({
    mutationFn: async (jobId: string) => {
      const { error } = await api.POST("/api/v1/jobs/{job_id}/retry", {
        params: { path: { job_id: jobId } },
      });
      if (error !== undefined) {
        throw new Error(apiErrorMessage(error, "İşleme yeniden başlatılamadı."));
      }
    },
    onSuccess: () => {
      toast.success("İşleme yeniden başlatıldı.");
      void queryClient.invalidateQueries({ queryKey: ["documents", tenderId] });
    },
    onError: (error: Error) => toast.error(userMessage(error)),
  });

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const contentType = resolveContentType(file);
      if (contentType === "application/octet-stream") {
        throw new Error("Bu dosya türü desteklenmiyor. PDF, DOCX veya XLSX yükleyin.");
      }
      if (file.size === 0) throw new Error("Dosya boş. Bozulmamış bir kopya yükleyin.");
      if (file.size > MAX_UPLOAD_BYTES) {
        throw new Error("Dosya 100 MB sınırını aşıyor. Dosyayı bölüp ayrı ayrı yükleyin.");
      }

      // 1) Doküman kaydı + imzalı yükleme URL'i (Idempotency-Key ile).
      const created = await api.POST("/api/v1/tenders/{tender_id}/documents", {
        params: { path: { tender_id: tenderId } },
        body: { filename: file.name, content_type: contentType, kind: kind as never },
        headers: { "Idempotency-Key": crypto.randomUUID() },
      });
      if (created.error !== undefined) {
        throw new Error(apiErrorMessage(created.error, "Doküman kaydı oluşturulamadı."));
      }

      // 2) Dosya doğrudan nesne depolamaya (imzalı URL) yüklenir.
      // Ağ/CORS/CSP reddi `fetch`i fırlatır ve tarayıcının ham İngilizce mesajı
      // ("Failed to fetch") kullanıcıya sızardı; HTTP hatasıyla aynı dile çevrilir.
      let putResponse: Response;
      try {
        putResponse = await fetch(created.data.upload_url, {
          method: "PUT",
          headers: { "content-type": contentType },
          body: file,
        });
      } catch {
        throw new Error(
          "Dosya depolamaya ulaşamadı. Bağlantınızı kontrol edip yeniden deneyin; sürerse yöneticinize bildirin.",
        );
      }
      if (!putResponse.ok) {
        throw new Error("Dosya depolamaya yüklenemedi. Birkaç dakika sonra yeniden deneyin.");
      }

      // 3) Tamamlama: sunucu doğrular ve işleme hattını kuyruğa atar.
      const completed = await api.POST("/api/v1/documents/{document_id}/complete", {
        params: { path: { document_id: created.data.document.id } },
      });
      if (completed.error !== undefined) {
        throw new Error(
          apiErrorMessage(
            completed.error,
            "Dosya doğrulamadan geçmedi. Tür ve boyutu kontrol edin.",
          ),
        );
      }
      return completed.data;
    },
    onSuccess: () => {
      if (fileInputRef.current !== null) fileInputRef.current.value = "";
      void queryClient.invalidateQueries({ queryKey: ["documents", tenderId] });
    },
  });

  const restRows: DocumentRow[] =
    documents.data?.map((document) => ({
      id: document.id,
      filename: document.filename,
      status: document.status,
      kind: document.kind,
      sizeBytes: document.size_bytes,
      job: null,
    })) ?? [];

  // SSE snapshot'ı geldiyse onu esas al; dosya boyutu/türü REST'ten tamamlanır.
  const restById = new Map(restRows.map((row) => [row.id, row]));
  const rows: DocumentRow[] = (
    snapshot?.documents.map((document) => ({
      id: document.id,
      filename: document.filename,
      status: document.status,
      kind: restById.get(document.id)?.kind ?? null,
      sizeBytes: restById.get(document.id)?.sizeBytes ?? null,
      job: document.job,
    })) ?? restRows
  ).filter((row) => !deletedIds.includes(row.id));

  const reviewReady = rows.some((row) => row.job?.status === "review_ready");

  // Canlı akış iş durumunu taşır; bir belge bitince bulgu listeleri eskir.
  const finished = rows.filter((row) => row.job?.status === "review_ready").length;
  useEffect(() => {
    if (finished === 0) return;
    for (const key of [
      "requirements",
      "deliverables",
      "risks",
      "timeline",
      "compliance",
      "analysis",
    ]) {
      void queryClient.invalidateQueries({ queryKey: [key, tenderId] });
    }
    void queryClient.invalidateQueries({ queryKey: ["tenders"] });
    void queryClient.invalidateQueries({ queryKey: ["panel"] });
  }, [finished, queryClient, tenderId]);

  if (tender.data === null) {
    return (
      <EmptyState
        icon={FileQuestion}
        title="İhale bulunamadı"
        description="Bu ihale silinmiş ya da çalışma alanınıza ait değil. İhaleler listesinden devam edin."
        action={
          <Button asChild variant="raised">
            <Link href="/tenders">İhalelerime dön</Link>
          </Button>
        }
        className="mt-10"
      />
    );
  }

  return (
    <TenderDetailView
      title={tender.data?.title ?? "İhale"}
      overview={overview}
      documents={rows}
      documentsState={
        documents.isPending && snapshot === null
          ? "loading"
          : documents.isError && snapshot === null
            ? "error"
            : "ready"
      }
      errorMessage={documents.isError ? userMessage(documents.error) : undefined}
      onRetry={() => void documents.refetch()}
      connected={connected}
      reviewHref={`/tenders/${tenderId}/review`}
      reviewReady={reviewReady}
      notice={reviewReady ? <AnalysisNotice tenderId={tenderId} className="mb-4" /> : undefined}
      deleteAction={
        // Adı bilinmeyen ihale silinmeye sunulmaz.
        tender.data == null ? undefined : (
          <DeleteTenderDialog tenderId={tenderId} title={tender.data.title} />
        )
      }
      documentAction={
        canWrite
          ? (row) => (
              <DeleteDocumentDialog
                tenderId={tenderId}
                documentId={row.id}
                filename={row.filename}
                onDeleted={() => setDeletedIds((ids) => [...ids, row.id])}
              />
            )
          : undefined
      }
      onRetryJob={canWrite ? (jobId) => retryJob.mutate(jobId) : undefined}
      retryingJobId={retryJob.isPending ? retryJob.variables : null}
      uploader={
        !canWrite ? (
          <SideNote title="İzleyici">
            Rolünüz bulguları görmeye izin verir; belge yüklemek için yöneticinizden üye rolü
            isteyin.
          </SideNote>
        ) : (
        <>
          <UploadCard
            kind={kind}
            onKindChange={setKind}
            onSubmit={(file) => upload.mutate(file)}
            pending={upload.isPending}
            error={upload.isError ? userMessage(upload.error) : null}
            fileInputRef={fileInputRef}
          />
          <SideNote title="İpucu">
            Teknik ve idari şartnameyi ayrı ayrı yükleyin. Zeyilname varsa onu da ekleyin; her
            belge ayrı analiz edilir, zeyilnamenin değiştirdiği maddeyi incelemede siz
            karşılaştırın.
          </SideNote>
        </>
        )
      }
    />
  );
}
