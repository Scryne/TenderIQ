import type { MetadataRoute } from "next";

/** Yalnız tanıtım ve hukuki sayfalar dizine girer; oturum ve tek kullanımlık bağlantı sayfaları girmez. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/panel",
        "/tenders",
        "/capability",
        "/usage",
        "/settings",
        "/design/",
        "/accept-invitation",
        "/reset-password",
        "/verify-email",
      ],
    },
  };
}
