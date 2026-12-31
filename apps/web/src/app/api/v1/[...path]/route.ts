// Aynı-origin API proxy'si: /api/v1/* isteklerini backend'e iletir.
//
// Cookie'deki kısa ömürlü erişim token'ı Authorization başlığına çevrilir; tarayıcı
// token'ı hiç görmez. Erişim token'ı süresi dolup backend 401 dönerse, refresh
// token'la (cookie) sessizce yenilenir ve istek bir kez yeniden denenir; yeni
// token'lar httpOnly cookie'lere yazılır. Yenilenemezse oturum cookie'leri
// temizlenir. Yanıt gövdesi akış olarak geçirilir (SSE dahil).

import { NextRequest } from "next/server";

import { API_URL, REFRESH_COOKIE, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/lib/server/backend";
import { refreshSession, serviceUnavailable, type RefreshResult } from "@/lib/server/refresh";

export const dynamic = "force-dynamic";

// İletilen istek başlıkları (allowlist — hop-by-hop/host başlıkları geçmez).
const FORWARDED_REQUEST_HEADERS = ["content-type", "accept", "idempotency-key"];

function buildHeaders(request: NextRequest, accessToken: string | undefined): Headers {
  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  // x-forwarded-for OLDUĞU GİBİ geçirilir; bu route kendi gördüğü istemci
  // adresini EKLEYEMEZ (App Router handler'ında soket adresi yoktur). Yani bu
  // katman güvenilir bir proxy hop'u DEĞİLDİR: başlık, önünde onu yazan gerçek
  // bir ters-proxy yoksa tamamen istemci kontrolündedir. Backend bu yüzden
  // varsayılan TRUSTED_PROXY_COUNT=0 ile başlığı yok sayar; değeri ancak Next'in
  // önüne nginx/Caddy/CDN konduğunda >0 yapın (bkz. .env.example).
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor !== null) headers.set("x-forwarded-for", forwardedFor);
  if (accessToken !== undefined) headers.set("authorization", `Bearer ${accessToken}`);
  return headers;
}

function setCookie(name: string, value: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${name}=${value}; Path=/; Max-Age=${SESSION_MAX_AGE_SECONDS}; HttpOnly; SameSite=Lax${secure}`;
}

function clearCookie(name: string): string {
  return `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`;
}

/**
 * Hedef adresi kurar; yol `/api/v1` altında kalmıyorsa null.
 *
 * Segmentler çözülmüş ya da kodlanmış gelebilir. `..` ve gizlenmiş `/` proxy'yi
 * dışarı açık olmaması gereken uçlara (`/readyz`, `/_test/inbox`) taşırdı.
 */
function backendUrl(path: string[]): URL | null {
  const segments: string[] = [];
  for (const raw of path) {
    let segment: string;
    try {
      segment = decodeURIComponent(raw);
    } catch {
      return null;
    }
    if (segment === "" || segment === "." || segment === ".." || /[\\/]/.test(segment)) return null;
    segments.push(encodeURIComponent(segment));
  }
  return new URL(`${API_URL}/api/v1/${segments.join("/")}`);
}

async function proxy(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await params;
  const target = backendUrl(path);
  if (target === null) {
    return Response.json(
      { error: { code: "not_found", message: "Kaynak bulunamadı." } },
      { status: 404 },
    );
  }
  target.search = request.nextUrl.search;

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  // Gövde bir kez okunur; olası yeniden deneme için tamponlanır (API gövdeleri
  // küçüktür — büyük dosyalar R2'ye imzalı URL ile doğrudan gider, proxy'den değil).
  const requestBody = hasBody ? await request.arrayBuffer() : undefined;

  const send = (token: string | undefined): Promise<Response> =>
    fetch(target, {
      method: request.method,
      headers: buildHeaders(request, token),
      body: requestBody,
      cache: "no-store",
    });

  let backendResponse: Response;
  let refreshed: RefreshResult | null = null;
  try {
    backendResponse = await send(request.cookies.get(SESSION_COOKIE)?.value);
  } catch {
    return serviceUnavailable();
  }

  // 401 → erişim token'ı süresi dolmuş olabilir: refresh token'la sessizce yenile.
  if (backendResponse.status === 401) {
    const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
    if (refreshToken !== undefined) {
      refreshed = await refreshSession(refreshToken);
      // Kimlik servisi yanıt vermiyor: oturum geçersiz DEĞİL, cookie'ler durur.
      if (refreshed.status === "unavailable") return serviceUnavailable(503);
      if (refreshed.status === "ok") {
        // Yeniden deneme düşse de yeni token'lar yazılmalı: eskisi artık kullanılmış.
        backendResponse = await send(refreshed.access).catch(() => serviceUnavailable());
      }
    }
  }

  // Gövde akış olarak geçirilir; içerik uzunluğu/kodlaması fetch tarafından
  // çözülmüş olabileceğinden bu başlıklar kopyalanmaz.
  const responseHeaders = new Headers(backendResponse.headers);
  responseHeaders.delete("content-encoding");
  responseHeaders.delete("content-length");
  responseHeaders.delete("transfer-encoding");

  if (refreshed?.status === "ok") {
    // Yenilenen token'lar cookie'lere yazılır (rotasyon: her ikisi de değişir).
    responseHeaders.append("set-cookie", setCookie(SESSION_COOKIE, refreshed.access));
    responseHeaders.append("set-cookie", setCookie(REFRESH_COOKIE, refreshed.refresh));
  } else if (backendResponse.status === 401) {
    // Yenilenemedi (refresh yok/geçersiz): oturum cookie'leri temizlenir; aksi
    // hâlde proxy (cookie var sanıp) /login ↔ /tenders döngüsü kurar.
    responseHeaders.append("set-cookie", clearCookie(SESSION_COOKIE));
    responseHeaders.append("set-cookie", clearCookie(REFRESH_COOKIE));
  }

  return new Response(backendResponse.body, {
    status: backendResponse.status,
    headers: responseHeaders,
  });
}

export { proxy as DELETE, proxy as GET, proxy as PATCH, proxy as POST, proxy as PUT };
