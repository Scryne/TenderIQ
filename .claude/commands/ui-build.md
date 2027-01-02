`DESIGN.md` ve `design/decisions.md` dosyalarını oku.

Görev: $ARGUMENTS ekranını tasarla ve kodla.

1. **Plan.** Ekran hangi tek soruyu cevaplıyor, asıl eylem ne, kanıt nerede duruyor? Kısa bir yerleşim çiz, onay bekle.
2. **Kod.** Mevcut bileşenleri kullan (`/design/tokens`). Gerçekçi Türkçe veri yaz; gerçek şartname ve kurum adı yok.
   Dolu, boş, süzgeçte boş, yükleniyor ve hata durumlarını yaz.
3. **Doğrulama.** `node scripts/shoot.mjs <rota> <etiket>` ile görüntü al, aç, kusurları düzelt, yeniden çek.
   Konsolda 0 hata, taşma yok, koyu tema ve klavye denenmiş.
4. **Kayıt.** `design/decisions.md` başına ne karar verildiğini ve nedenini yaz.
