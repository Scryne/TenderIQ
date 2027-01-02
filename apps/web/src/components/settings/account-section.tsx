"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { BadgeCheck, Building2, LogOut, Mail } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { InlineError } from "@/components/states";
import { StatusPill } from "@/components/status-pill";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { useMe, useSessionActions } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/tenders";
import { cn } from "@/lib/utils";
import { apiErrorMessage, userMessage } from "@/lib/errors";

export function AccountSection() {
  const { switchOrg, logout } = useSessionActions();
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const me = useMe();

  const memberships = useQuery({
    queryKey: ["memberships"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/auth/memberships");
      if (error !== undefined) throw new Error("Organizasyonlar alınamadı.");
      return data;
    },
  });

  const resend = useMutation({
    mutationFn: async () => {
      const { error } = await api.POST("/api/v1/auth/resend-verification");
      if (error !== undefined) {
        throw new Error(apiErrorMessage(error, "Doğrulama bağlantısı gönderilemedi."));
      }
    },
    onSuccess: () => toast.success("Doğrulama bağlantısı e-postanıza gönderildi."),
    onError: (error: Error) => toast.error(userMessage(error)),
  });

  async function handleSwitch(organizationId: string) {
    setSwitchingId(organizationId);
    await switchOrg(organizationId);
    setSwitchingId(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader className="block">
          <CardTitle as="h2">Hesap</CardTitle>
          <CardDescription>
            Güvenlik bildirimleri ve davet e-postaları bu adrese gönderilir.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 pt-3">
          {me.isPending && <Skeleton className="h-9 w-72" />}
          {me.isError && <InlineError message={userMessage(me.error)} onRetry={() => void me.refetch()} />}
          {me.data !== undefined && (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Mail aria-hidden className="size-[18px] text-ink-2" />
                <span className="text-lg font-medium break-all">{me.data.email}</span>
                {me.data.email_verified ? (
                  <StatusPill tone="success" label="Doğrulandı" />
                ) : (
                  <StatusPill tone="warning" label="Doğrulanmadı" />
                )}
                {me.data.full_name != null && me.data.full_name !== "" && (
                  <span className="text-ink-2">{me.data.full_name}</span>
                )}
              </div>

              {!me.data.email_verified && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-warning-weak px-4 py-3">
                  <p className="min-w-0 flex-1 basis-64">
                    E-posta adresiniz doğrulanmadı. Parola sıfırlama ve güvenlik bildirimleri
                    doğrulanana kadar ulaşmaz.
                  </p>
                  <Button variant="raised" size="sm" loading={resend.isPending} onClick={() => resend.mutate()}>
                    <BadgeCheck />
                    Doğrulama bağlantısı gönder
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="block">
          <CardTitle as="h2">Çalışma alanlarım</CardTitle>
          <CardDescription>
            Aynı hesapla birden fazla organizasyonda yer alabilirsiniz. Etkin alan, tüm
            ekranlardaki verileri belirler.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 pt-4">
          {memberships.isPending && <Skeleton className="h-14 w-full" />}
          {memberships.isError && (
            <InlineError
              message={userMessage(memberships.error)}
              onRetry={() => void memberships.refetch()}
            />
          )}
          {memberships.data?.map((membership) => (
            <div
              key={membership.organization_id}
              className={cn(
                "flex flex-wrap items-center gap-3 rounded-md px-4 py-3",
                membership.is_active ? "bg-brand-weak" : "bg-surface-2",
              )}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-md bg-surface">
                <Building2 aria-hidden className="size-4 text-ink-2" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {membership.organization_name}
                </p>
                <p className="truncate text-sm text-ink-2">
                  {membership.organization_slug}
                </p>
              </div>
              <Badge tone="neutral">{ROLE_LABELS[membership.role] ?? membership.role}</Badge>
              {membership.is_active ? (
                <Badge tone="ink">Etkin</Badge>
              ) : (
                <Button
                  variant="raised"
                  size="sm"
                  loading={switchingId === membership.organization_id}
                  disabled={switchingId !== null}
                  onClick={() => void handleSwitch(membership.organization_id)}
                >
                  Bu alana geç
                </Button>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="block">
          <CardTitle as="h2">Oturum</CardTitle>
          <CardDescription>
            Ortak kullanılan bir bilgisayardaysanız işiniz bittiğinde oturumu kapatın.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          <Button variant="danger-ghost" onClick={() => void logout()}>
            <LogOut />
            Oturumu kapat
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
