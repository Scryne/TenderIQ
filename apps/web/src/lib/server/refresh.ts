// Refresh token rotasyonu — `/api/v1` proxy'si ve org değiştirme ucu ortak kullanır.
//
// Sonuç üç durumludur ve ayrım kullanıcı için önemlidir: `rejected` oturumun
// gerçekten bittiğini söyler (cookie'ler silinir), `unavailable` ise yalnız kimlik
// servisine o an ulaşılamadığını. İkisini aynı saymak, kısa bir kesintide herkesin
// geçerli oturumunu silerdi.

import { API_URL } from "./backend";

export type RefreshResult =
  | { status: "ok"; access: string; refresh: string }
  | { status: "rejected" }
  | { status: "unavailable" };

/** Refresh token'la yeni access+refresh alır (rotasyon: eskisi bir daha kullanılamaz). */
export async function refreshSession(refreshToken: string): Promise<RefreshResult> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: "no-store",
    });
  } catch {
    return { status: "unavailable" };
  }
  if (response.status >= 500 || response.status === 429) return { status: "unavailable" };
  if (!response.ok) return { status: "rejected" };

  const tokens = (await response.json().catch(() => null)) as {
    access_token?: unknown;
    refresh_token?: unknown;
  } | null;
  if (typeof tokens?.access_token !== "string" || typeof tokens.refresh_token !== "string") {
    return { status: "unavailable" };
  }
  return { status: "ok", access: tokens.access_token, refresh: tokens.refresh_token };
}

/** Kimlik/API servisine ulaşılamadığında dönen tutarlı hata zarfı. */
export function serviceUnavailable(status: 502 | 503 = 502): Response {
  return Response.json(
    {
      error: {
        code: "internal_error",
        message: "Sunucuya ulaşılamadı. Birkaç dakika sonra yeniden deneyin.",
      },
    },
    { status },
  );
}
