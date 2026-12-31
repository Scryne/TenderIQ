import { createApiClient } from "@tenderiq/api-client";

/**
 * Uygulama genelinde paylaşılan, tip-güvenli API istemcisi.
 *
 * Çağrılar aynı-origin `/api/v1` proxy'sine gider (`app/api/v1/[...path]`);
 * proxy, httpOnly cookie'deki oturum token'ını Authorization'a çevirip
 * backend'e iletir. Token tarayıcı JS'ine hiç açılmaz.
 */
export const api = createApiClient({ baseUrl: "" });

/** Oturum gerektirmeyen sayfalar: 401 burada olağandır, yönlendirme yapılmaz. */
const PUBLIC_PATHS = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/accept-invitation",
];

api.use({
  onResponse({ response }) {
    // Proxy sessiz yenilemeyi denedi ve olmadı: oturum bitti. Yönlendirilmezse
    // her kart ayrı ayrı "yüklenemedi" der ve "Yeniden dene" hiçbir işe yaramaz.
    if (response.status !== 401 || typeof window === "undefined") return;
    const { pathname, search } = window.location;
    if (PUBLIC_PATHS.some((path) => pathname.startsWith(path))) return;
    // Tam sayfa yükleme bilinçli: istemci yönlendirmesi eski sorgu önbelleğini taşırdı.
    const login = new URL("/login", window.location.origin);
    login.searchParams.set("next", pathname + search);
    window.location.assign(login);
  },
});
