"use client";

/**
 * Abonelik durumu ve iptal akışı.
 *
 * `/sartlar` koşulsuz cayma hakkı verir; arayüz bunu zorlaştırmaz: iptal plana
 * geçmekle aynı derinliktedir, tutma teklifi yoktur, geri alma iptalin yazıldığı
 * yerdedir. Kırmızı düğme de değildir, çünkü dönem sonuna kadar geri alınabilir.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Notice } from "@/components/notice";
import { InlineError } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { apiErrorMessage, userMessage } from "@/lib/errors";

/** Abonelik verisini etkileyen tüm sorgular, değişiklikten sonra birlikte tazelenir. */
const AFFECTED_QUERIES = [["subscription"], ["usage"], ["billing-plans"]];

export function SubscriptionCard({ isAdmin }: { isAdmin: boolean }) {
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const subscription = useQuery({
    queryKey: ["subscription"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/billing/subscription");
      if (error !== undefined) throw new Error("Abonelik bilgisi alınamadı.");
      return data;
    },
  });

  function invalidateAll() {
    for (const queryKey of AFFECTED_QUERIES) {
      void queryClient.invalidateQueries({ queryKey });
    }
  }

  const cancel = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/api/v1/billing/subscription/cancel");
      if (error !== undefined) {
        throw new Error(apiErrorMessage(error, "Abonelik iptal edilemedi. Bir kez daha deneyin."));
      }
      return data;
    },
    onSuccess: (result) => {
      setConfirmOpen(false);
      invalidateAll();
      toast.success(
        result.current_period_end === null
          ? "Abonelik iptal edildi."
          : `Abonelik iptal edildi. Erişiminiz ${formatDate(result.current_period_end)} tarihine kadar sürüyor.`,
      );
    },
    onError: (error: Error) => toast.error(userMessage(error)),
  });

  const resume = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/api/v1/billing/subscription/resume");
      if (error !== undefined) {
        throw new Error(apiErrorMessage(error, "İptal geri alınamadı. Bir kez daha deneyin."));
      }
      return data;
    },
    onSuccess: () => {
      invalidateAll();
      toast.success("İptal geri alındı. Aboneliğiniz devam ediyor.");
    },
    onError: (error: Error) => toast.error(userMessage(error)),
  });

  const keepPlan = useMutation({
    mutationFn: async (plan: "free" | "pro" | "enterprise") => {
      const { error } = await api.POST("/api/v1/billing/checkout", { body: { plan } });
      if (error !== undefined) {
        throw new Error(apiErrorMessage(error, "Plan değişikliği geri alınamadı."));
      }
    },
    onSuccess: () => {
      invalidateAll();
      toast.success("Plan değişikliği geri alındı.");
    },
    onError: (error: Error) => toast.error(userMessage(error)),
  });

  if (subscription.isPending) {
    return (
      <Card>
        <CardHeader>
          <CardTitle as="h2">Abonelik</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 pt-0">
          <Skeleton className="h-5 w-64" />
          <Skeleton className="h-9 w-40" />
        </CardContent>
      </Card>
    );
  }

  if (subscription.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle as="h2">Abonelik</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <InlineError
            message={userMessage(subscription.error)}
            onRetry={() => void subscription.refetch()}
          />
        </CardContent>
      </Card>
    );
  }

  const data = subscription.data;
  const canceling = data.cancel_at_period_end;
  const busy = cancel.isPending || resume.isPending || keepPlan.isPending;

  return (
    <Card>
      <CardHeader>
        <div className="min-w-0">
          <CardTitle as="h2">Abonelik</CardTitle>
          <CardDescription>
            {canceling
              ? "Aboneliğiniz dönem sonunda sona erecek."
              : data.next_charge_at !== null
                ? `${data.plan_name} planı, iptal edilene kadar her dönem yenilenir.`
                : "Ücretsiz plandasınız; tahsilat yapılmıyor."}
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4 pt-4">
        {canceling && data.current_period_end !== null && (
          <Notice tone="warning">
            <span>
              <strong className="font-medium text-ink-1">{data.plan_name}</strong> erişiminiz{" "}
              <strong className="font-medium text-ink-1">
                {formatDate(data.current_period_end)}
              </strong>{" "}
              tarihine kadar sürüyor. Bu tarihte ücretsiz plana geçilecek ve yeni tahsilat
              yapılmayacak.
            </span>
          </Notice>
        )}

        {!canceling && data.pending_plan !== null && data.current_period_end !== null && (
          <Notice tone="info" icon={CalendarClock}>
            <span>
              {formatDate(data.current_period_end)} tarihinde{" "}
              <strong className="font-medium text-ink-1">{data.pending_plan_name}</strong> planına
              geçilecek. O tarihe kadar mevcut kotanız değişmez.
            </span>
          </Notice>
        )}

        {!canceling && data.next_charge_at !== null && (
          <dl>
            <dt className="text-sm text-ink-2">Sıradaki tahsilat</dt>
            <dd className="mt-0.5 text-xl font-medium">
              {formatDate(data.next_charge_at)}
            </dd>
          </dl>
        )}

        {!isAdmin && (data.can_cancel || data.can_resume) && (
          <p className="text-ink-2">
            Abonelik değişikliği yönetici yetkisi gerektirir. Organizasyon yöneticinizle görüşün.
          </p>
        )}

        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            {data.can_resume && (
              <Button variant="secondary" loading={resume.isPending} onClick={() => resume.mutate()}>
                <RotateCcw aria-hidden />
                İptali geri al
              </Button>
            )}

            {!canceling && data.pending_plan !== null && (
              <Button
                variant="secondary"
                loading={keepPlan.isPending}
                onClick={() => keepPlan.mutate(data.plan)}
              >
                <RotateCcw aria-hidden />
                {data.plan_name} planında kal
              </Button>
            )}

            {data.can_cancel && (
              <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
                <Button variant="secondary" onClick={() => setConfirmOpen(true)} disabled={busy}>
                  Aboneliği iptal et
                </Button>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Aboneliği iptal et</DialogTitle>
                    <DialogDescription>
                      İptali dönem sonuna kadar geri alabilirsiniz.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogBody className="flex flex-col gap-3">
                    <p className="text-ink-2">
                      {data.current_period_end === null
                        ? `${data.plan_name} erişiminiz dönem sonuna kadar sürer, yeni tahsilat yapılmaz.`
                        : `${data.plan_name} erişiminiz ${formatDate(data.current_period_end)} tarihine kadar sürer. Bu tarihte ücretsiz plana geçersiniz ve yeni tahsilat yapılmaz.`}
                    </p>
                    <p className="text-ink-2">
                      İhaleleriniz, dokümanlarınız ve bulgularınız silinmez; ücretsiz plan
                      limitleri geçerli olur.
                    </p>
                    {cancel.isError && <InlineError message={userMessage(cancel.error)} />}
                  </DialogBody>
                  <DialogFooter>
                    <DialogClose asChild>
                      <Button variant="secondary" disabled={cancel.isPending}>
                        Vazgeç
                      </Button>
                    </DialogClose>
                    <Button loading={cancel.isPending} onClick={() => cancel.mutate()}>
                      Aboneliği iptal et
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
