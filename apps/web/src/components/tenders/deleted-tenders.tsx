"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Undo2 } from "lucide-react";

import { InlineError } from "@/components/states";
import { useRestoreTender } from "@/components/tenders/use-restore-tender";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { userMessage } from "@/lib/errors";
import { formatDate, formatNumber } from "@/lib/format";
import { useCanWrite } from "@/lib/session";

/** Silinen ama henüz kalıcı olarak yok edilmeyen ihaleler. Yoksa çizilmez. */
export function DeletedTenders() {
  const canWrite = useCanWrite();
  const restore = useRestoreTender();
  const deleted = useQuery({
    queryKey: ["tenders", "deleted"],
    enabled: canWrite,
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/tenders/deleted");
      if (error !== undefined) throw new Error("Silinen ihaleler yüklenemedi.");
      return data;
    },
  });

  if (deleted.isError) {
    return (
      <InlineError message={userMessage(deleted.error)} onRetry={() => void deleted.refetch()} />
    );
  }
  if (!canWrite || deleted.data === undefined || deleted.data.length === 0) return null;

  return (
    <details className="group rounded-lg border border-border">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-5 py-3.5 font-semibold [&::-webkit-details-marker]:hidden">
        Silinen ihaleler
        <span className="font-normal text-ink-2">{formatNumber(deleted.data.length)}</span>
        <ChevronDown
          aria-hidden
          className="ml-auto size-4 text-ink-2 transition-transform group-open:rotate-180"
        />
      </summary>
      <ul className="divide-y divide-border border-t border-border px-5">
        {deleted.data.map((tender) => (
          <li key={tender.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <div className="min-w-0 flex-1 basis-56">
              <p className="font-medium break-words">{tender.title}</p>
              <p className="text-sm text-ink-2">
                {formatDate(tender.deleted_at)} tarihinde silindi,{" "}
                {formatDate(tender.purge_at)} tarihinde kalıcı olarak yok edilecek
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              aria-label={`Geri al: ${tender.title}`}
              loading={restore.isPending && restore.variables === tender.id}
              disabled={restore.isPending}
              onClick={() => restore.mutate(tender.id)}
            >
              <Undo2 aria-hidden />
              Geri al
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
