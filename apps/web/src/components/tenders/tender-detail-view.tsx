"use client";

import { ArrowLeft, ArrowRight, FileText, UploadCloud } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode, type RefObject } from "react";

import { Figure } from "@/components/metric";
import { PipelineProgress } from "@/components/tenders/pipeline";
import { EmptyState, ErrorState, InlineError } from "@/components/states";
import { StatusPill } from "@/components/status-pill";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { daysUntil, formatBytes, formatDate, formatNumber, parseDay } from "@/lib/format";
import type { TenderOverview } from "@/lib/overview";
import { DOCUMENT_KINDS, DOCUMENT_KIND_LABELS } from "@/lib/tenders";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

export type DocumentRow = {
  id: string;
  filename: string;
  status: string;
  kind?: string | null;
  sizeBytes?: number | null;
  job: { id: string; status: string; error_message: string | null; attempts: number } | null;
};

/** İhale detayı: analiz nerede kaldı, incelemeye geçilebilir mi. */
export function TenderDetailView({
  title,
  overview,
  documents,
  documentsState,
  errorMessage,
  onRetry,
  connected,
  reviewHref,
  reviewReady,
  uploader,
  deleteAction,
  documentAction,
  notice,
  onRetryJob,
  retryingJobId,
}: {
  title: string;
  overview?: TenderOverview;
  documents: DocumentRow[];
  documentsState: "ready" | "loading" | "error";
  errorMessage?: string;
  onRetry?: () => void;
  connected: boolean;
  reviewHref: string;
  reviewReady: boolean;
  uploader: ReactNode;
  deleteAction?: ReactNode;
  /** Belge satırının eylemi (silme); izleyici rolünde verilmez. */
  documentAction?: (document: DocumentRow) => ReactNode;
  /** Analizin eksik kaldığı yerler. */
  notice?: ReactNode;
  onRetryJob?: (jobId: string) => void;
  retryingJobId?: string | null;
}) {
  return (
    <>
      <header className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-3">
        <Button asChild variant="secondary" size="icon">
          <Link href="/tenders" aria-label="İhalelerime dön" title="İhalelerime dön">
            <ArrowLeft aria-hidden />
          </Link>
        </Button>
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="text-2xl font-medium break-words">{title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill
            tone={connected ? "success" : "neutral"}
            label={connected ? "Canlı izleniyor" : "Bağlanıyor"}
          />
          {deleteAction}
          {reviewReady ? (
            <Button asChild variant="brand">
              <Link href={reviewHref}>
                Bulguları incele
                <ArrowRight aria-hidden />
              </Link>
            </Button>
          ) : (
            // Belgeler okunamadıysa analizin bitip bitmediği bilinmez.
            documentsState === "ready" && (
              <p className="text-sm text-ink-2">Analiz bitince inceleme açılır</p>
            )
          )}
        </div>
      </header>

      {reviewReady && overview !== undefined && <Summary overview={overview} />}
      {notice}

      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-label="Dokümanlar" className="flex min-w-0 flex-col gap-2.5">
          {documentsState === "loading" && (
            <div className="flex flex-col gap-2.5" aria-busy>
              <Skeleton className="h-28 rounded-lg" />
              <Skeleton className="h-28 rounded-lg" />
            </div>
          )}
          {documentsState === "error" && (
            <ErrorState
              title="Dokümanlar yüklenemedi"
              description={errorMessage ?? "Sunucuya ulaşılamıyor. Yeniden deneyin."}
              onRetry={onRetry}
              compact
            />
          )}
          {documentsState === "ready" && documents.length === 0 && (
            <EmptyState
              icon={FileText}
              title="Henüz doküman yok"
              description="Teknik ve idari şartnameyi yükleyin. Analiz yükleme biter bitmez kendiliğinden başlar."
              compact
            />
          )}
          {documentsState === "ready" &&
            documents.map((document) => (
              <article key={document.id} className="rounded-lg bg-surface-2 px-5 py-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-md bg-surface text-brand">
                    <FileText aria-hidden className="size-[18px]" strokeWidth={1.8} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-base font-semibold" title={document.filename}>
                      {document.filename}
                    </h2>
                    <p className="text-sm text-ink-2">
                      {[
                        document.kind != null &&
                          (DOCUMENT_KIND_LABELS[document.kind] ?? document.kind),
                        document.sizeBytes != null && formatBytes(document.sizeBytes),
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  </div>
                  {document.status === "pending_upload" && (
                    <StatusPill tone="neutral" label="Yükleme bekleniyor" />
                  )}
                  {document.status === "failed" && (
                    <StatusPill tone="danger" label="Yükleme başarısız" />
                  )}
                  {document.status === "uploaded" && document.job === null && (
                    <StatusPill tone="info" label="Kuyruğa alınıyor" />
                  )}
                  {documentAction?.(document)}
                </div>
                {document.job !== null && (
                  <PipelineProgress
                    status={document.job.status}
                    errorMessage={document.job.error_message}
                    attempts={document.job.attempts}
                    onRetry={
                      onRetryJob === undefined ? undefined : () => onRetryJob(document.job!.id)
                    }
                    retrying={retryingJobId === document.job.id}
                    className="mt-4"
                  />
                )}
              </article>
            ))}
        </section>
        <div className="flex min-w-0 flex-col gap-3.5">{uploader}</div>
      </div>
    </>
  );
}

function Summary({ overview }: { overview: TenderOverview }) {
  const now = useNow();
  const due = overview.deadline?.due_date == null ? null : parseDay(overview.deadline.due_date);
  const days = due === null ? null : daysUntil(due, now);
  const waiting = overview.finding_count - overview.decided_count;
  const cell =
    "border-border max-lg:odd:pr-4 max-lg:even:border-l max-lg:even:pl-4 lg:border-l lg:px-5 lg:first:border-l-0 lg:first:pl-0";
  return (
    <div className="mb-4 grid grid-cols-2 gap-y-4 border-y border-border py-4 lg:grid-cols-4">
      <Figure
        className={cell}
        label="Son teklif"
        value={days === null ? "Belirsiz" : formatNumber(Math.abs(days))}
        unit={days === null ? undefined : days < 0 ? "gün önce" : "gün kaldı"}
        qualifier={
          due === null ? "Şartnamede tarih bulunamadı" : formatDate(due)
        }
      />
      <Figure
        className={cell}
        label="Eleme riski"
        value={formatNumber(overview.exposure_count)}
        unit="madde"
        tone={overview.exposure_count > 0 ? "danger" : "ink"}
        qualifier={overview.exposure_count > 0 ? "Önce bunlara bakın" : "Çıkan madde yok"}
      />
      <Figure
        className={cell}
        label="Verilen karar"
        value={formatNumber(overview.decided_count)}
        unit={`/ ${formatNumber(overview.finding_count)}`}
        qualifier={waiting > 0 ? `${formatNumber(waiting)} bulgu bekliyor` : "Bekleyen bulgu yok"}
      />
      <Figure
        className={cell}
        label="Okunan sayfa"
        value={formatNumber(overview.page_count)}
        qualifier={`${formatNumber(overview.document_count)} dokümanda`}
      />
    </div>
  );
}

/** Yükleme kartı. Sürükle-bırak alanı ile dosya seçici aynı `input`u kullanır. */
export function UploadCard({
  kind,
  onKindChange,
  onSubmit,
  pending,
  error,
  fileInputRef,
}: {
  kind: string;
  onKindChange: (kind: string) => void;
  onSubmit: (file: File) => void;
  pending: boolean;
  error?: string | null;
  fileInputRef: RefObject<HTMLInputElement | null>;
}) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  // Başarılı yüklemede üst bileşen input'u boşaltır; etiket de boşalmalı, yoksa
  // alan hâlâ yüklenmiş dosyayı "seçili" gösterir. Hatada input dolu kalır ve
  // ad korunur (aynı dosyayla yeniden deneme).
  useEffect(() => {
    if (!pending && fileInputRef.current !== null && fileInputRef.current.value === "") {
      setFileName(null);
    }
  }, [pending, fileInputRef]);

  return (
    <section aria-labelledby="yukleme-baslik" className="rounded-lg border border-border px-5 py-[18px]">
      <h2 id="yukleme-baslik" className="text-lg font-semibold">
        Şartname yükle
      </h2>
      <p className="mt-0.5 text-sm text-ink-2">
        En çok 100 MB. Taranmış belge de okunur; analiz yükleme bitince kendiliğinden başlar.
      </p>
      <form
        className="mt-4 flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const file = fileInputRef.current?.files?.[0];
          if (file !== undefined) onSubmit(file);
        }}
      >
        <label
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const dropped = event.dataTransfer.files[0];
            if (dropped !== undefined && fileInputRef.current !== null) {
              fileInputRef.current.files = event.dataTransfer.files;
              setFileName(dropped.name);
            }
          }}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-1.5 rounded-[14px] border-[1.5px] border-dashed px-4 py-7 text-center transition-colors duration-150",
            // Dosya alanı görsel olarak gizli; klavye odağı kutuda görünür.
            "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand",
            dragging || fileName !== null
              ? "border-brand bg-brand-weak"
              : "border-border-strong hover:border-brand hover:bg-brand-weak",
          )}
        >
          <UploadCloud aria-hidden className="size-6 text-brand" strokeWidth={1.6} />
          <span className="font-semibold break-all">
            {fileName ?? "Dosyayı sürükleyin veya seçin"}
          </span>
          <span className="text-sm text-ink-2">PDF, DOCX ya da XLSX</span>
          <input
            ref={fileInputRef}
            type="file"
            required
            accept=".pdf,.docx,.xlsx"
            className="sr-only"
            onChange={(event) => setFileName(event.target.files?.[0]?.name ?? null)}
          />
        </label>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="document-kind">Doküman türü</Label>
          <Select value={kind} onValueChange={onKindChange}>
            <SelectTrigger id="document-kind" aria-describedby="document-kind-help" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DOCUMENT_KINDS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p id="document-kind-help" className="text-sm text-ink-2">
            Belge listesinde ve veri dökümünde görünür; analizin kapsamını değiştirmez.
          </p>
        </div>

        {error != null && error !== "" && <InlineError message={error} />}

        <Button type="submit" loading={pending} className="w-full">
          <UploadCloud aria-hidden />
          Yükle ve analiz et
        </Button>
      </form>
    </section>
  );
}

/** Yan sütunda kısa not: rol açıklaması, ipucu. */
export function SideNote({ title, children }: { title: string; children: ReactNode }) {
  return (
    <aside className="rounded-lg bg-surface-2 px-5 py-4">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-0.5 text-ink-2">{children}</p>
    </aside>
  );
}
