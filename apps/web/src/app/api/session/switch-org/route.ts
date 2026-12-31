// Aktif organizasyonu değiştirir: backend'ten hedef org için yeni token'lar alır ve
// httpOnly cookie'lere yazar (çoklu-org, Sprint 3.3-E). Mevcut oturumun erişim token'ı
// süresi dolmuşsa refresh token'la sessizce yenilenip yeniden denenir.

import { NextRequest, NextResponse } from "next/server";

import { API_URL, REFRESH_COOKIE, SESSION_COOKIE } from "@/lib/server/backend";
import { refreshSession } from "@/lib/server/refresh";
import { writeSessionCookies } from "@/lib/server/session";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body: unknown = await request.json().catch(() => null);
  const organizationId =
    body != null && typeof body === "object"
      ? (body as { organization_id?: unknown }).organization_id
      : undefined;
  if (typeof organizationId !== "string") {
    return NextResponse.json(
      { error: { code: "validation_error", message: "organization_id gerekli." } },
      { status: 422 },
    );
  }

  const accessToken = request.cookies.get(SESSION_COOKIE)?.value;
  if (accessToken === undefined) {
    return NextResponse.json(
      { error: { code: "unauthorized", message: "Oturum bulunamadı." } },
      { status: 401 },
    );
  }

  const call = (token: string): Promise<Response> =>
    fetch(`${API_URL}/api/v1/auth/switch-org`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ organization_id: organizationId }),
      cache: "no-store",
    });

  let backendResponse: Response;
  // Rotasyon eski refresh token'ı yakar: değişim başarısız olsa bile yeni çift
  // cookie'ye yazılmazsa kullanıcı bir sonraki yenilemede oturumunu kaybeder.
  let rotated: { access_token: string; refresh_token: string } | null = null;
  const reply = (body: unknown, status: number): NextResponse => {
    const response = NextResponse.json(body, { status });
    if (rotated !== null) writeSessionCookies(response, rotated);
    return response;
  };
  const unreachable = {
    error: { code: "internal_error", message: "Kimlik servisine ulaşılamadı." },
  };

  try {
    backendResponse = await call(accessToken);
    const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
    if (backendResponse.status === 401 && refreshToken !== undefined) {
      const refreshed = await refreshSession(refreshToken);
      if (refreshed.status === "unavailable") return reply(unreachable, 503);
      if (refreshed.status === "ok") {
        rotated = { access_token: refreshed.access, refresh_token: refreshed.refresh };
        backendResponse = await call(refreshed.access);
      }
    }
  } catch {
    return reply(unreachable, 502);
  }

  const payload: unknown = await backendResponse.json().catch(() => null);
  if (!backendResponse.ok) {
    return reply(
      payload ?? { error: { code: "internal_error", message: "Organizasyon değiştirilemedi." } },
      backendResponse.status,
    );
  }
  const tokens = payload as { access_token?: string; refresh_token?: string | null } | null;
  if (typeof tokens?.access_token !== "string") {
    return reply({ error: { code: "internal_error", message: "Beklenmeyen yanıt." } }, 502);
  }
  const response = NextResponse.json({ ok: true });
  writeSessionCookies(response, {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
  });
  return response;
}
