"use client";

import { CheckCircle2, Loader2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { AuthNotice } from "@/components/auth/auth-layout";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

type State = "pending" | "success" | "error" | "unavailable";

/**
 * Doğrulama isteği token başına BİR kez gider.
 *
 * Token tek kullanımlıktır; efektin iki kez koşması (React StrictMode, geri/ileri
 * gezinme) ikinci isteği "geçersiz" yapar ve doğrulanmış kullanıcıya hata
 * gösterirdi. Aynı token için aynı sonuç paylaşılır.
 */
const requests = new Map<string, Promise<Exclude<State, "pending">>>();

function verify(token: string): Promise<Exclude<State, "pending">> {
  const known = requests.get(token);
  if (known !== undefined) return known;
  const request = api
    .POST("/api/v1/auth/verify-email", { body: { token } })
    .then(({ error, response }): Exclude<State, "pending"> => {
      if (error === undefined) return "success";
      return response.status >= 500 ? "unavailable" : "error";
    })
    .catch((): Exclude<State, "pending"> => "unavailable")
    .then((state) => {
      if (state === "unavailable") requests.delete(token); // yeniden denenebilir
      return state;
    });
  requests.set(token, request);
  return request;
}

function VerifyEmail() {
  const token = useSearchParams().get("token");
  const [result, setResult] = useState<State>("pending");
  const [attempt, setAttempt] = useState(0);
  // Bağlantıda token yoksa sonuç render sırasında bellidir; bunu efektte state'e
  // yazmak gereksiz bir ikinci render (ve bir kare "doğrulanıyor…") demekti.
  const state: State = token === null ? "error" : result;

  useEffect(() => {
    if (token === null) return;
    let cancelled = false;
    void verify(token).then((next) => {
      if (!cancelled) setResult(next);
    });
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  return (
    <AuthNotice title="E-posta doğrulama">
      <div className="flex items-start gap-3">
        {state === "pending" && (
          <Loader2 aria-hidden className="mt-0.5 size-4 shrink-0 animate-spin text-ink-3" />
        )}
        {state === "success" && (
          <CheckCircle2
            aria-hidden
            className="mt-0.5 size-4 shrink-0 text-success"
            strokeWidth={1.75}
          />
        )}
        {(state === "error" || state === "unavailable") && (
          <TriangleAlert
            aria-hidden
            className="mt-0.5 size-4 shrink-0 text-danger"
            strokeWidth={1.75}
          />
        )}
        <p aria-live="polite">
          {state === "pending" && "E-posta adresiniz doğrulanıyor…"}
          {state === "success" &&
            "E-posta adresiniz doğrulandı. Artık tüm özellikleri kullanabilirsiniz."}
          {state === "error" &&
            "Bağlantı geçersiz ya da süresi dolmuş. Ayarlar sayfasından yeni bir doğrulama e-postası isteyin."}
          {state === "unavailable" &&
            "Sunucuya ulaşılamadı; bağlantınız hâlâ geçerli. Birkaç dakika sonra yeniden deneyin."}
        </p>
      </div>
      {state === "unavailable" && (
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => {
            setResult("pending");
            setAttempt((value) => value + 1);
          }}
        >
          Yeniden dene
        </Button>
      )}
      <Button asChild className="w-full">
        <Link href={state === "error" ? "/settings" : "/panel"}>
          {state === "error" ? "Ayarlara git" : "Panele git"}
        </Link>
      </Button>
    </AuthNotice>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmail />
    </Suspense>
  );
}
