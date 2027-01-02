"use client";

// Kök layout dahil her şeyin çöktüğü durumda gösterilen son çare hata sayfası.
// Render hatası Sentry'ye raporlanır (DSN yoksa captureException no-op'tur).
//
// Kök layout çöktüğünde de çalışmalı: globals.css yüklenmemiş olabilir. Bu yüzden
// stil satır içidir ve renkler globals.css'teki açık tema değerleridir.
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="tr">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#eeefee",
          color: "#1b1719",
          fontFamily: '"Segoe UI", system-ui, sans-serif',
          padding: "24px",
        }}
      >
        <main style={{ maxWidth: "440px", textAlign: "center" }}>
          <h1 style={{ margin: 0, fontSize: "20px", fontWeight: 600, letterSpacing: "-0.01em" }}>
            Beklenmeyen bir hata oluştu
          </h1>
          <p style={{ margin: "10px 0 0", fontSize: "14px", lineHeight: "22px", color: "#5b5558" }}>
            Hata kaydedildi. Sayfayı yeniden yüklemeyi deneyin; sorun sürerse birkaç dakika sonra
            yeniden girin.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: "20px",
              height: "38px",
              padding: "0 16px",
              fontSize: "14px",
              fontWeight: 600,
              color: "#ffffff",
              background: "#1b1719",
              border: "none",
              borderRadius: "999px",
              cursor: "pointer",
            }}
          >
            Yeniden dene
          </button>
          {error.digest !== undefined && (
            <p
              style={{
                margin: "16px 0 0",
                fontSize: "12.5px",
                color: "#5b5558",
              }}
            >
              Hata kodu: {error.digest}
            </p>
          )}
        </main>
      </body>
    </html>
  );
}
