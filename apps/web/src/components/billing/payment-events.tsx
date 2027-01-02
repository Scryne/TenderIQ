"use client";

import type { components } from "@tenderiq/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { InlineError } from "@/components/states";
import { StatusPill, type StatusTone } from "@/components/status-pill";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { apiErrorMessage, userMessage } from "@/lib/errors";
import { formatDateTime, formatNumber } from "@/lib/format";

type PaymentEvent = components["schemas"]["DeadLetterResponse"];

const EVENT_LABELS: Record<string, string> = {
  "subscription.activated": "Abonelik başladı",
  "subscription.renewed": "Dönem ödemesi alındı",
  "subscription.canceled": "Abonelik iptal edildi",
  "subscription.past_due": "Dönem ödemesi alınamadı",
  "subscription.order.success": "Dönem ödemesi alındı",
  "subscription.order.failure": "Dönem ödemesi alınamadı",
};

const STATUS: Record<PaymentEvent["status"], { tone: StatusTone; label: string }> = {
  pending: { tone: "warning", label: "Bekliyor" },
  resolved: { tone: "success", label: "İşlendi" },
  discarded: { tone: "neutral", label: "Kapatıldı" },
};

const OUTCOME: Record<string, string> = {
  applied: "Ödeme olayı işlendi, aboneliğiniz güncellendi.",
  duplicate: "Bu olay daha önce işlenmiş; aboneliğinizde bir şey değişmedi.",
  stale: "Aboneliğiniz bu olaydan daha güncel; hiçbir şey değişmedi.",
};

/** Ödeme sağlayıcısından gelip aboneliğe yansımayan olaylar. Uç yalnız yöneticiye açık. */
export function PaymentEventsCard() {
  const queryClient = useQueryClient();
  const [view, setView] = useState<"pending" | "all">("pending");
  const events = useQuery({
    queryKey: ["payment-events"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/billing/dead-letters", {
        params: { query: { limit: 200 } },
      });
      if (error !== undefined) throw new Error("Ödeme olayları alınamadı.");
      return data;
    },
  });

  const retry = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await api.POST(
        "/api/v1/billing/dead-letters/{dead_letter_id}/retry",
        { params: { path: { dead_letter_id: id } } },
      );
      if (error !== undefined) {
        throw new Error(apiErrorMessage(error, "Olay işlenemedi. Biraz sonra yeniden deneyin."));
      }
      return data;
    },
    onSuccess: (result) => {
      const message = OUTCOME[result.outcome] ?? "Olay yeniden işlendi.";
      if (result.outcome === "applied") toast.success(message);
      else toast.info(message);
    },
    onError: (error: Error) => toast.error(userMessage(error)),
    onSettled: () => {
      for (const key of ["payment-events", "subscription", "usage", "billing-plans"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });

  const all = events.data ?? [];
  const pending = all.filter((event) => event.status === "pending");
  const rows = view === "pending" ? pending : all;

  return (
    <Card>
      <CardHeader className="flex-wrap">
        <div className="min-w-0 flex-1 basis-72">
          <CardTitle as="h2">Ödeme olayları</CardTitle>
          <CardDescription>
            Ödeme sağlayıcısının bildirdiği ama aboneliğinize yansımayan olaylar. Yeniden işlemek
            çift tahsilata yol açmaz.
          </CardDescription>
        </div>
        <Badge tone="outline">Yönetici görür</Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 pt-4">
        {events.isPending && <Skeleton className="h-16 w-full" />}
        {events.isError && (
          <InlineError message={userMessage(events.error)} onRetry={() => void events.refetch()} />
        )}
        {all.length > 0 && (
          <SegmentedControl
            label="Ödeme olaylarını süz"
            value={view}
            onValueChange={setView}
            options={[
              { value: "pending", label: `Bekleyen ${formatNumber(pending.length)}` },
              { value: "all", label: `Tümü ${formatNumber(all.length)}` },
            ]}
          />
        )}
        {events.data !== undefined && rows.length === 0 && (
          <p className="flex items-center gap-2 text-ink-2">
            <CircleCheck aria-hidden className="size-[18px] shrink-0 text-success" />
            Bekleyen ödeme olayı yok; gelen bildirimlerin hepsi işlendi.
          </p>
        )}
        {rows.length > 0 && (
          <ul className="divide-y divide-border">
            {rows.map((event) => {
              const status = STATUS[event.status];
              const label = EVENT_LABELS[event.event_type] ?? "Ödeme bildirimi";
              return (
                <li key={event.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {label}
                      <StatusPill tone={status.tone} label={status.label} />
                    </p>
                    <p className="mt-0.5 text-ink-2 break-words">{event.error}</p>
                    <p className="mt-0.5 text-sm text-ink-2 break-all">
                      {formatDateTime(event.last_attempt_at)}, {formatNumber(event.attempts)}{" "}
                      deneme, {event.event_type}
                    </p>
                  </div>
                  {event.status === "pending" &&
                    (event.payload === null ? (
                      <p className="max-w-60 text-sm text-ink-2">
                        Bildirimin içeriği okunamadı; yeniden işlenemez.
                      </p>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Yeniden işle: ${label}, ${formatDateTime(event.last_attempt_at)}`}
                        loading={retry.isPending && retry.variables === event.id}
                        disabled={retry.isPending}
                        onClick={() => retry.mutate(event.id)}
                      >
                        Yeniden işle
                      </Button>
                    ))}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
