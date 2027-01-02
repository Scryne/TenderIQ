# CLAUDE.md: TenderIQ

## Arayüz

Arayüz içeren her görevde, kod yazmadan önce `DESIGN.md` okunur. Renk, tipografi ve bileşen kuralları oradadır;
kesin değerler `apps/web/src/app/globals.css` içindedir.

- Görsel doğrulama atlanmaz: dört genişlikte görüntü alınır, açılıp bakılır, konsol hatası ve taşma sıfırdır.
- Her arayüz işinin sonunda `design/decisions.md` başına kısa bir kayıt eklenir.

```bash
pnpm --filter @tenderiq/web dev        # ayrı terminalde, :3000
node scripts/shoot.mjs <rota> [etiket] # 375/768/1440/1920, çıktı design/shots/
```

`/design/tokens` ve `/design/preview` sunucu olmadan bütün token'ları, bileşenleri ve ekran durumlarını gösterir.

## Genel kurallar

- Türkçe biçimlendirme `Intl.*` ile, yalnız `apps/web/src/lib/format.ts` üzerinden yapılır.
- Ön yüz arka uca yalnız `@tenderiq/api-client` üzerinden erişir (tip güvenli sözleşme).
- Harici kod üreten araçların çıktısı commit'lenmeden önce okunur (prompt injection riski).
- `next build`, dev sunucusu ayaktayken çalıştırılmaz (`.next` bozulur).
