import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { registerHooks } from "node:module";
import type { AddressInfo } from "node:net";

import { expect, test } from "@playwright/test";

/**
 * Oturum katmanının (BFF) birim testi — tarayıcı ve gerçek API olmadan.
 *
 * Sınanan şey hata anındaki davranıştır; gerçek yığında "kimlik servisi tam
 * yenileme anında düştü" hâli belirleyici biçimde üretilemez. Arka uç yerine,
 * yanıtı her testin belirlediği yerel bir HTTP sunucusu durur.
 */
type Reply = { status: number; body?: unknown };
type Handler = (path: string, authorization: string | undefined) => Reply | "drop";

let server: Server;
let handler: Handler;
let calls: { path: string; forwardedFor: string | undefined }[];
type Route = typeof import("../apps/web/src/app/api/v1/[...path]/route");
type SwitchRoute = typeof import("../apps/web/src/app/api/session/switch-org/route");
type AcceptRoute = typeof import("../apps/web/src/app/api/session/accept-invitation/route");
let proxy: Route;
let switchOrg: SwitchRoute;
let accept: AcceptRoute;
let NextRequest: typeof import("../apps/web/node_modules/next/server").NextRequest;

test.beforeAll(async () => {
  server = createServer((request: IncomingMessage, response: ServerResponse) => {
    const path = request.url ?? "";
    calls.push({ path, forwardedFor: request.headers["x-forwarded-for"] as string | undefined });
    request.resume();
    request.on("end", () => {
      const reply = handler(path, request.headers.authorization);
      if (reply === "drop") {
        request.socket.destroy();
        return;
      }
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(JSON.stringify(reply.body ?? {}));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  // Next paketleyicisi olmadan Node, uzantısız "next/server" yolunu çözemez.
  registerHooks({
    resolve: (specifier, context, nextResolve) =>
      nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context),
  });
  // Rota modülleri adresi yüklenirken okur; bu yüzden içe aktarma burada yapılır.
  process.env.API_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  ({ NextRequest } = await import("../apps/web/node_modules/next/server.js"));
  proxy = await import("../apps/web/src/app/api/v1/[...path]/route");
  switchOrg = await import("../apps/web/src/app/api/session/switch-org/route");
  accept = await import("../apps/web/src/app/api/session/accept-invitation/route");
});

test.afterAll(() => {
  server.close();
});

test.beforeEach(() => {
  calls = [];
});

const COOKIES = "tenderiq_token=eski; tenderiq_refresh=yenile";

function call(path: string[], cookie = COOKIES): Promise<Response> {
  const request = new NextRequest("http://site.test/api/v1/x", { headers: { cookie } });
  return proxy.GET(request, { params: Promise.resolve({ path }) });
}

function switchRequest(): Promise<Response> {
  return switchOrg.POST(
    new NextRequest("http://site.test/api/session/switch-org", {
      method: "POST",
      headers: { cookie: COOKIES, "content-type": "application/json" },
      body: JSON.stringify({ organization_id: "11111111-1111-1111-1111-111111111111" }),
    }),
  );
}

const NEW_TOKENS = { access_token: "yeni", refresh_token: "yeni-yenile" };

test("süresi dolan oturum sessizce yenilenir ve yeni çift yazılır", async () => {
  handler = (path, authorization) => {
    if (path.endsWith("/auth/refresh")) return { status: 200, body: NEW_TOKENS };
    return authorization === "Bearer yeni" ? { status: 200, body: { ok: 1 } } : { status: 401 };
  };
  const response = await call(["tenders"]);
  expect(response.status).toBe(200);
  const cookies = response.headers.getSetCookie().join("\n");
  expect(cookies).toContain("tenderiq_token=yeni;");
  expect(cookies).toContain("tenderiq_refresh=yeni-yenile;");
});

for (const [name, reply] of [
  ["503 dönerse", { status: 503 }],
  ["bağlantıyı koparırsa", "drop"],
] as const) {
  test(`kimlik servisi yenilemede ${name} oturum silinmez`, async () => {
    handler = (path) => (path.endsWith("/auth/refresh") ? reply : { status: 401 });
    const response = await call(["tenders"]);
    expect(response.status).toBe(503);
    expect(response.headers.getSetCookie()).toEqual([]);
  });
}

test("yenileme kesin reddedilirse cookie'ler temizlenir", async () => {
  handler = () => ({ status: 401 });
  const response = await call(["tenders"]);
  expect(response.status).toBe(401);
  expect(response.headers.getSetCookie().join("\n")).toContain("tenderiq_token=; Path=/; Max-Age=0");
});

test("API'ye ulaşılamazsa JSON 502 döner", async () => {
  handler = () => "drop";
  const response = await call(["tenders"]);
  expect(response.status).toBe(502);
  expect((await response.json()).error.message).toContain("ulaşılamadı");
});

for (const path of [["..", "..", "readyz"], ["%2e%2e", "%2e%2e", "readyz"], ["..%2f..%2freadyz"]]) {
  test(`proxy /api/v1 dışına çıkmaz: ${path.join("/")}`, async () => {
    handler = () => ({ status: 200 });
    expect((await call(path)).status).toBe(404);
    expect(calls).toEqual([]);
  });
}

test("çalışma alanı değişimi düşse de yenilenen oturum kaybolmaz", async () => {
  handler = (path, authorization) => {
    if (path.endsWith("/auth/refresh")) return { status: 200, body: NEW_TOKENS };
    return { status: authorization === "Bearer yeni" ? 403 : 401 };
  };
  const response = await switchRequest();
  expect(response.status).toBe(403);
  expect(response.headers.getSetCookie().join("\n")).toContain("tenderiq_refresh=yeni-yenile;");
});

test("davet kabulü istemci adresini iletir ve açılan oturumu bildirir", async () => {
  // Hesap önceden vardı (account_created=false) ama parolası şimdi belirlendi.
  handler = () => ({ status: 200, body: { account_created: false, tokens: NEW_TOKENS } });
  const response = await accept.POST(
    new NextRequest("http://site.test/api/session/accept-invitation", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
      body: JSON.stringify({ token: "t" }),
    }),
  );
  expect(calls[0].forwardedFor).toBe("203.0.113.9");
  expect((await response.json()).signed_in).toBe(true);
});
