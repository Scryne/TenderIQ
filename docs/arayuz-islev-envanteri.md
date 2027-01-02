# Arayüz işlev envanteri

Tarih: 2026-12-31, yeni arayüze göre güncellendi: 2027-01-02. Amaç: arayüz yeniden yazılırken hiçbir işlevin
kaybolmaması. Görünüm (renk, düzen,
yazı tipi) burada yoktur; `DESIGN.md` konusudur. Her satırın yeni arayüzde karşılığı var.

Yollar `apps/web/src/` altındadır; `lib/`, `components/` ve `app/` ile başlar. API yolları `/api/v1`
önekiyle okunur (`GET /tenders` = `GET /api/v1/tenders`).

## 1. Taşıyıcı katman (arayüz değişse de kalır)

| Dosya | İş |
|---|---|
| `proxy.ts` | Her sayfaya nonce'lu CSP. Oturum cookie'si yoksa `/panel`, `/tenders`, `/capability`, `/usage`, `/settings` (alt yolları dâhil) → `/login?next=<yol+sorgu>`. |
| `app/api/v1/[...path]/route.ts` | Bütün API çağrılarının geçtiği aynı kökenli proxy. Cookie'yi `Authorization`'a çevirir, 401'de bir kez sessizce yeniler, akışı (SSE, dosya) geçirir. `..` içeren yol 404, API'ye ulaşılamazsa 502, yenileme servisi yoksa 503 (cookie silinmez), yenileme reddedilirse 401 + cookie silinir. |
| `app/api/session/route.ts` | `POST` giriş (cookie yazar), `DELETE` çıkış (`POST /auth/logout` + cookie siler). |
| `app/api/session/switch-org/route.ts` | Çalışma alanı değiştirir, yeni token çiftini yazar. |
| `app/api/session/accept-invitation/route.ts` | Davet kabulü; dönen `signed_in` true ise oturum açılmıştır. |
| `app/api/capability-profile/route.ts` | Profil okuma; profil yoksa `null` döner (404'ü hata saymaz). |
| `app/api/csp-report/route.ts` | CSP ihlal raporları (log + Sentry). |
| `lib/api.ts` | Tipli istemci. Korumalı sayfada 401 → `/login?next=…` (tam sayfa yükleme). |
| `lib/session.ts` | `useMe`, `useCanWrite` (izleyici değilse true), `useSessionActions` (`switchOrg`, `logout`; ikisi de sorgu önbelleğini boşaltır). |
| `lib/errors.ts` | `apiErrorMessage` (sunucunun nedeni), `userMessage` (ağ hatasını Türkçeye çevirir). |
| `lib/next-path.ts` | Girişten sonra yalnız site içi yola dönüş. |
| `lib/tender-stream.ts` | `GET /tenders/{id}/stream` (SSE); koparsa 3 sn sonra yeniden bağlanır; `not_found` olayında durur. |
| `components/providers.tsx` | Sorgu önbelleği (30 sn taze, 1 yeniden deneme, odakta yenileme yok), tema (varsayılan açık, sistem destekli), ipucu gecikmesi 200 ms. |
| `lib/format.ts` | Türkçe sayı, para, bayt, tarih (İstanbul dilimi) ve kalan gün. |

İncelemede `j` sonraki, `k` önceki bulguya geçer. "İçeriğe geç" bağlantısı kabukta, tanıtımda ve hukuki
sayfalarda ilk odaktır. Menü, sekme, pencere ve seçiciler Radix'in ok/Enter/Esc davranışını kullanır.

## 2. Roller

| Rol | Yapabildiği |
|---|---|
| Yönetici (`admin`) | Her şey: plan ve abonelik, davet, üye rolü, üye çıkarma, hesap kapatma, yönetici teşhisi. |
| Üye (`member`) | İhale açma/silme, yükleme, inceleme, yorum, rapor, yetkinlik beyanı. |
| İzleyici (`viewer`) | Yalnız okur: ihale, bulgu, belge önizleme, yorum ve geçmiş, kullanım, üyeler, kendi verisini indirme. |

İzleyicide gizlenenler: Yeni ihale, Sil, yükleme kartı (yerine açıklama notu), işi yeniden dene, bulgu seçimi,
toplu işlem, onayla/reddet/düzelt/geri al, yorum yazma, Rapor indir, profil kaydetme (alan salt okunur). Asıl
kapı sunucudadır (403). Rol bilinmiyorken düğmeler gösterilir.

## 3. Uygulama kabuğu

`components/shell/app-shell.tsx`, `components/shell/page-header.tsx`, `components/theme-toggle.tsx`

| Öğe | Davranış | Bağlantı |
|---|---|---|
| Çalışma alanı seçici | Etkin alan işaretli ve devre dışı; başka alan seçilince önbellek boşalır, `/panel` açılır, bildirim çıkar. Altında "Çalışma alanı ayarları". | `GET /auth/memberships`, `POST /api/session/switch-org` |
| Gezinme | Panel, İhalelerim, Yetkinlik profili, Kullanım ve abonelik, Ayarlar; etkin olan `aria-current`. | |
| Kenar çubuğunu daralt/genişlet | Tercih `localStorage` `tiq.sidebar`; daraltılmışken adlar ipucunda, marka `/panel`'e gider. | |
| Mobil menü | `lg` altında altta sabit beş sekme. | |
| Geri bağlantısı | İhale ayrıntısı ve incelemede başlığın solunda. | |
| Plan özeti | Kenar çubuğunda doküman ve sayfa kotası, "Planı yönet". | `GET /usage` |
| İhalelerde ara | `/tenders`'a gider. | |
| Tema | Açık/koyu; ilk boyada yer tutucu. | |
| Hesap menüsü | Ad, rol, e-posta; Hesap ayarları; Oturumu kapat. `me` gelene dek devre dışı. | `GET /auth/me`, `DELETE /api/session` |

Bildirimler: "Çalışma alanı değiştirildi.", "Çalışma alanı değiştirilemedi. Bir kez daha deneyin.",
"Oturum kapatılamadı. Bağlantınızı kontrol edip yeniden deneyin."

## 4. Uygulama sayfaları (oturum gerekir)

### `/panel` · `app/(app)/panel/page.tsx`, `components/panel/panel-view.tsx` · `GET /panel`

- Süren analiz varken 15 sn'de bir kendini yeniler.
- Durumlar: yükleniyor (iskelet), hata (Yeniden dene), ihale yok ("Panel ilk ihalenizle açılır" + Yeni ihale), dolu.
- Dört sayaç: Eleme riski (`exposures_total`, `exposure_tenders`), İncelemeye hazır, Verilen karar, Analiz sürüyor. Aylık kota kenar çubuğunda.
- Öndeki ihale: kalan gün, karar bekleyen, zarfa girecek belge, takvim çizgisi, "Bulguları incele", "Rapor indir". "Kararınızı bekliyor" listesinden doğrudan onay.
- Eleme riski sayacı yalnız inceleme bitmiş ve eksik yoksa olumlu tonda. `incomplete_tenders` ya da `unassessed_tenders` > 0 ise "Analiz eksik" ve "Bu liste eksik olabilir: …" uyarısı; hazır ihale yoksa "İncelenmiş ihale yok".
- "Eleme riski taşıyan maddeler": ilk 6, her biri incelemeye bağlantı, kaynak sayfa/madde, ihale adı, "Karşılanmıyor"/"Yüksek risk" etiketi; fazlası "N madde daha var".
- "Son teklif takvimi": ilk 6; tarih ayrıştırılamadıysa metin gösterilir, kalan gün etiketi yalnız tarihli maddede (geçti / ≤3 gün / ≤10 gün / diğer). Kalan gün İstanbul gününe göre, dakikada bir tazelenir.
- "Bu dönemki kullanım" (doküman, sayfa ölçerleri) → "Planı yönet" (`/usage`). "Devam eden analizler" → ihale.

### `/tenders` · `app/(app)/tenders/page.tsx`, `components/tenders/tender-list-view.tsx` · `GET /tenders`

- Durum süzgeci: Tümü, İncelemeye hazır, Analiz ediliyor, Taslak, Arşiv (her birinde sayı). Başlıkta arama (Türkçe büyük/küçük harf).
- Satır: başlık, durum ipucu, durum; hazırsa "Bulguları incele" (`/review`), değilse "Aç". Mobilde kart.
- Durumlar: yükleniyor, hata + Yeniden dene, hiç ihale yok, süzgeç sonucu boş. Analiz sürerken 15 sn'de bir yenilenir.
- **Yeni ihale** (`components/tenders/new-tender-dialog.tsx`, `POST /tenders`): İhale başlığı (zorunlu, en çok 200). Başarıda ihale sayfası açılır. Sunucu hatası pencerede.

### `/tenders/[id]` · `app/(app)/tenders/[id]/page.tsx`, `components/tenders/tender-detail-view.tsx`

`GET /tenders/{id}`, `GET /tenders/{id}/documents`, `GET /tenders/{id}/analysis`, SSE `/tenders/{id}/stream`

- Bağlantı durumu: "Canlı izleniyor" / "Bağlanıyor". Bir belge bitince bulgu, panel ve liste sorguları tazelenir.
- İhale bulunamadı durumu (sayfa içinde). Hazırsa "Bulguları incele", değilse "Analiz bitince inceleme açılır".
- Belge kartı: ad, tür, boyut; "Yükleme bekleniyor", "Yükleme başarısız", "Kuyruğa alınıyor".
- İşleme adımları (`components/tenders/pipeline.tsx`): Kuyrukta, Ayrıştırma, İndeksleme, Çıkarım, Hazır. Başarısızda sunucunun nedeni, deneme sayısı, "Yeniden dene" (`POST /jobs/{id}/retry`).
- Yükleme kartı: sürükle-bırak ya da seç; `.pdf .docx .xlsx`; en çok 100 MB ve boş dosya reddi istemcide; Doküman türü (Teknik, İdari, Sözleşme, Zeyilname, Diğer; analiz kapsamını değiştirmez). Akış: `POST /tenders/{id}/documents` → depoya imzalı PUT → `POST /documents/{id}/complete`. Kota, depolama, doğrulanmamış e-posta ve tür hataları sunucu metniyle.
- Eksik analiz notu (`components/tenders/analysis-notice.tsx`): işlenemeyen belgelerin adı, süren belgeler, kaynağına bağlanamadığı için gizlenen bulgu sayısı. Özet alınamazsa "doğrulanamadı" + Yeniden dene.
- **Sil** (`delete-tender-dialog.tsx`, `DELETE /tenders/{id}`): onay penceresi, 30 gün açıklaması. Bildirimde "Geri al" (`POST /tenders/{id}/restore`); bildirim kapandıktan sonra listenin altındaki silinen ihaleler bölümünden de geri alınır.
- **Belgeyi sil** (`DELETE /documents/{id}`): onay penceresi; belgenin bulguları ve kararları da gider, geri alınamaz.

### `/tenders/[id]/review` · `app/(app)/tenders/[id]/review/page.tsx`

`GET /tenders/{id}/{requirements|deliverables|risks|timeline|compliance}`, `GET /tenders/{id}/documents`, `GET /documents/{id}/file`

- Kategoriler (sayılarıyla): Tümü, Gereksinim, Belge, Risk, Takvim, Uygunluk. Kategori değişince süzgeç ve seçim sıfırlanır.
- Süzgeçler: tür (riskte önem, uygunlukta durum), inceleme durumu, "Yalnız zorunlu" (gereksinim ve belge), Sıfırla.
- İlerleme: karar verilen / toplam (bütün bulgular). Karardan sonra sıradaki bekleyen bulguya geçilir; karar kaydedilemezse aynı bulguya dönülür.
- Bir tür yüklenemezse "Yüklenemeyen tür: …" ve "Bulgular yüklenemedi" yazar; "bulgu çıkarılmadı" denmez.
- Satır (`components/review/finding-queue.tsx`; karar ve eylemler `decision-panel.tsx`): metin, sayfa ve madde, etiketler, inceleme durumu. Tıklama belgeyi o sayfaya götürür ve alıntıyı vurgular. Eylemler: Onayla, Reddet, Düzelt, İncelemeyi geri al, Yorumlar, Geçmiş.
- Toplu işlem: görünenlerin tümünü seç, onayla, reddet, vazgeç. Yalnız görünen satırlara uygulanır; 500'lük parçalarla `POST /tenders/{id}/findings/bulk-review`; atlanan sayısı bildirilir.
- Kararlar iyimser uygulanır, hata olursa geri alınır ve liste tazelenir (`components/review/use-finding-review.ts`; `PATCH /requirements|deliverables|risks|timeline-events|compliance-results/{id}`).
- **Düzelt** (`edit-finding-dialog.tsx`): gereksinim (metin, tür, zorunlu), belge (ad, tür, zorunlu), risk (metin, önem, kategori), takvim (öğe, tür, değer), uygunluk (durum, gerekçe). Yalnız değişen alan gider; değişiklik yoksa "Değişiklik yapılmadı."; hata olursa pencere açık kalır.
- **Yorumlar** (`GET/POST /findings/{kind}/{id}/comments`): en çok 4000 karakter; boş, yükleniyor, hata.
- **Geçmiş** (`GET /findings/{kind}/{id}/history`): eylem, zaman, alan bazında eski → yeni.
- Belge bölmesi (`pdf-viewer.tsx`): belge seçici, önceki/sonraki sayfa, vurgu. Durumlar: liste yükleniyor, liste hatası, önizlenebilir PDF yok, bağlantı hatası, dosya inmedi, PDF açılamadı, henüz seçim yok. DOCX/XLSX'te ya da konum yoksa alıntı metin olarak gösterilir.
- Boş kategori metni duruma göre değişir: uygunluk (profil açıklaması), analiz tam ("bulunamadı"), analiz eksik ("elle de kontrol edin").
- **Rapor indir** (`export-dialog.tsx`, `POST /tenders/{id}/export`): Word ya da Excel; "Onay bekleyen bulguları da dahil et". Eksik analiz uyarısı raporun içine de yazılır.

### `/capability` · `app/(app)/capability/page.tsx` · `GET /api/capability-profile`, `POST /capability-profile`

- Serbest metin (en çok 100.000), karakter sayacı, 200'ün altında "kısa görünüyor", "Kaydedilmemiş değişiklik var", "Kayıtlı", Tanımlı/Tanımlı değil.
- Boşken "Başlıklarla başla" şablonu. Okuma hatasında alan kilitlenir (kayıtlı beyan ezilmesin).
- Açıklama: uygunluk, belge işlenirken kayıtlı beyana göre çıkarılır; eski belgeler yeniden değerlendirilmez.

### `/usage` · `app/(app)/usage/page.tsx`, `components/billing/*`

`GET /usage`, `GET /billing/plans`, `GET /billing/subscription`, `GET /usage/admin`

- Bu dönem: analiz bütçesi (harcanan, ayrılan, kalan), doküman ve sayfa ölçerleri, %80 ve dolu metinleri, yenilenme tarihi; bütçe dolunca yöneticiye "Planları gör" (`#planlar`). İlk kullanım boş durumu. Depolama ayrı kart.
- Abonelik: sıradaki tahsilat; iptal (`POST /billing/subscription/cancel`, onay penceresi, yazı yazdırılmaz); iptali geri al (`…/resume`); planlı düşürmede "… planında kal" (`POST /billing/checkout`). Yönetici değilse açıklama.
- Planlar: Ücretsiz, Pro, Kurumsal. "Bu plana geç" (`POST /billing/checkout`): `checkout_url` https ise oraya gider, değilse hata; `effective_at` varsa tarihli bildirim. Mevcut plan, bekleyen plan, iptal varken engel, kurumsalda satış e-postası.
- Yönetici teşhisi (yalnız yönetici): harcama, ayrılan, tavan, çağrı, tutarı hesaplanamayan; kur yok / kur eski / fiyatlanamayan / doğrulanmamış model notları. Uygulanamamış ödeme olayları ve yeniden deneme (`components/billing/payment-events.tsx`; `GET /billing/dead-letters`, `POST …/{id}/retry`).

### `/settings` · `app/(app)/settings/page.tsx`, `components/settings/*`

| Sekme | İşlev | API |
|---|---|---|
| Hesap | E-posta, doğrulandı durumu, ad; "Doğrulama bağlantısı gönder"; çalışma alanları (kısa ad, rol, "Bu alana geç"); Oturumu kapat | `POST /auth/resend-verification`, `GET /auth/memberships` |
| Üyeler | Liste, rol değiştirme ve çıkarma (yönetici; kendisi hariç; onay penceresi), "Doğrulanmadı" | `GET /members`, `PATCH/DELETE /members/{id}` |
| Davetler (yalnız yönetici) | E-posta (zorunlu), rol (Üye, İzleyici, Yönetici); bekleyenler, geçerlilik, süresi doldu, iptal | `GET/POST /invitations`, `DELETE /invitations/{id}` |
| Verilerim | "Verilerimi indir" (JSON); yöneticide "Hesabı kapat" (kısa ad yazılarak onay; sağlayıcı iptali olmazsa 503 nedeni) | `GET /organizations/current/export`, `POST /organizations/current/close` |

## 5. Kimlik sayfaları

| Rota | Alanlar ve durumlar | API |
|---|---|---|
| `/login` (`app/login/`) | E-posta, parola; 401 / 429 / genel hata ayrı; canlı oturum varsa `/tenders`; `?next=` | `POST /api/session` |
| `/register` (`app/register/page.tsx`) | Firma unvanı*, kısa ad (unvandan türer, "Değiştir", `lib/slug.ts` ile geçerlilik), ad soyad, iş e-postası*, parola* (≥8). Sonuçlar: oturum açılır → `/panel`; "Sıraya alındınız"; "Bu adrese e-posta ulaşmıyor" | `POST /auth/register` |
| `/forgot-password` | E-posta; gönderildi ekranı; oran sınırı ve kesinti hatası | `POST /auth/forgot-password` |
| `/reset-password?token=` | Yeni parola; token yok; hata + "Yeni bağlantı iste"; başarı | `POST /auth/reset-password` |
| `/verify-email?token=` | Doğrulanıyor, doğrulandı, geçersiz, ulaşılamadı + Yeniden dene. İstek token başına bir kez gider | `POST /auth/verify-email` |
| `/accept-invitation?token=` | Organizasyon, rol, e-posta; yeni ya da doğrulanmamış hesapta ad ve parola (≥8), mevcut hesapta yalnız onay; yükleniyor, geçersiz, ulaşılamadı. Oturum açıldıysa `/panel`, değilse `/login` | `GET /invitations/lookup`, `POST /api/session/accept-invitation` |

## 6. Herkese açık sayfalar

- `/` (`app/page.tsx`): çapa bağlantıları Kanıt, Yetenekler, Nasıl çalışır, Fiyatlandırma, Güvenlik; Giriş yap, Ücretsiz başla, Kanıtı gör, Güven merkezi, satış ve demo e-postası; plan rakamları (3 doküman/35 sayfa, 60/390, sınırsız; ₺0, ₺1.500, özel).
- `/kvkk`, `/sartlar`, `/trust`, `/dpa` (`components/marketing/legal-shell.tsx`, `config/legal.config.ts`): içindekiler, alt işleyen tablosu, VERBİS notu; eksik alan varken taslak uyarısı ve `[alan]` yer tutucuları. `#saklama` ve `/#fiyatlandirma` çapaları başka sayfalardan bağlanır.
- `not-found.tsx` (Panele git, İhalelerim), `global-error.tsx` (Yeniden dene, `req_` kodu, Sentry).
- `/design/tokens`, `/design/preview`, `/design/shell`: iç tasarım kataloğu, arama motoruna kapalı.

## 7. Ortam değişkeniyle açılan kollar

| Değişken | Arayüze etkisi |
|---|---|
| `SIGNUP_MODE=waitlist` | Kayıt hesap açmaz; "Sıraya alındınız". Varsayılan `open`. |
| `REQUIRE_VERIFIED_EMAIL` | Açıkken doğrulanmamış kullanıcı yükleyemez ve davet gönderemez (403 metni gösterilir). |
| `EMAIL_PROVIDER` | Adres bastırma listesindeyse kayıtta "Bu adrese e-posta ulaşmıyor". |
| `BLOCK_DISPOSABLE_EMAIL_DOMAINS` | Geçici e-postayla kayıt reddi. |
| `BILLING_PROVIDER` | `manual` planı anında açar; `iyzico`/`fake` `checkout_url` döndürür, plan webhook'la açılır. |
| `LLM_USD_TRY_RATE`, `…_DATE`, `…_MAX_AGE_DAYS` | Yönetici teşhisindeki kur notları. |
| `UPLOAD_MAX_SIZE_BYTES`, `DATA_RETENTION_DAYS`, `INVITATION_TOKEN_TTL_HOURS` | Sunucu sınırları; arayüzdeki 100 MB ve 30 gün metinleri varsayılana göre yazılıdır. |
| `NEXT_PUBLIC_STORAGE_ORIGIN` | Belge önizlemesinin indiği köken; yanlışsa bölme boş kalır. |
| `NEXT_PUBLIC_SENTRY_DSN` | Boşken hata izleme kapalı. |

## 8. Ucu olup arayüzü olmayanlar

| Uç | Not |
|---|---|
| `GET /organizations/current`, `GET /jobs/{id}` | Arayüz kullanmıyor. |
| İhale arşivleme | `archived` süzgeci var, arşivleyen uç yok. |
| `components/system-status.tsx` (`GET /system/version`) | Hiçbir sayfaya bağlı değil. |
