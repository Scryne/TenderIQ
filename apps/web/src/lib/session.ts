"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { api } from "@/lib/api";

/** Oturumdaki kullanıcı — kabuk, ayarlar ve yetki kontrolleri aynı önbelleği paylaşır. */
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/auth/me");
      if (error !== undefined) throw new Error("Oturum bilgisi alınamadı.");
      return data;
    },
  });
}

/**
 * Kullanıcı bu çalışma alanında yazabilir mi (izleyici rolü yazamaz).
 *
 * Asıl kapı sunucudadır (403); burası izleyiciye çalışmayacak düğme göstermemek
 * için. Rol bilinmiyorken yazılabilir sayılır: `/me` hatası üyenin düğmelerini
 * yok etmemeli.
 */
export function useCanWrite(): boolean {
  return useMe().data?.role !== "viewer";
}

/**
 * Çalışma alanı değiştirme ve çıkış.
 *
 * İkisi de sorgu önbelleğini BOŞALTIR: anahtarlar çalışma alanını içermez,
 * temizlenmezse yeni alanda eski alanın ihaleleri görünmeye devam eder.
 */
export function useSessionActions() {
  const router = useRouter();
  const queryClient = useQueryClient();

  async function switchOrg(organizationId: string): Promise<boolean> {
    try {
      const response = await fetch("/api/session/switch-org", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ organization_id: organizationId }),
      });
      if (!response.ok) throw new Error();
    } catch {
      toast.error("Çalışma alanı değiştirilemedi. Bir kez daha deneyin.");
      return false;
    }
    toast.success("Çalışma alanı değiştirildi.");
    // Açık sayfa eski alanın ihalesi olabilir; panel her alanda geçerlidir.
    router.push("/panel");
    await queryClient.resetQueries();
    router.refresh();
    return true;
  }

  async function logout(): Promise<void> {
    try {
      const response = await fetch("/api/session", { method: "DELETE" });
      if (!response.ok) throw new Error();
    } catch {
      toast.error("Oturum kapatılamadı. Bağlantınızı kontrol edip yeniden deneyin.");
      return;
    }
    router.push("/login");
    queryClient.clear();
    router.refresh();
  }

  return { switchOrg, logout };
}
