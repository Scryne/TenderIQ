"""Uygulama yapılandırması (12-factor): ayarlar ortam değişkenlerinden okunur."""

from __future__ import annotations

import os
from enum import StrEnum
from functools import lru_cache
from typing import Annotated, Self

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

MIN_AUTH_SECRET_LENGTH = 32  # HS256 için RFC 7518 §3.2 önerisi

# Ollama bağlam-tavanı hesabı için karakter→token oranı (§6.9). TR metin qwen
# tokenizasyonunda ~2.5-3.5 kar/token; 3 (biraz temkinli) kullanılır — daha
# düşük değer daha AZ chunk (daha güvenli, sessiz kırpmaya karşı) demektir.
_OLLAMA_PROMPT_CHARS_PER_TOKEN = 3

# Yurt dışına aktarım sayılmayan bölgeler (ADR-0013). "local" süreç/ağ içidir
# (Ollama); "tr" yurt içi barındırılan bir sağlayıcıdır.
_DOMESTIC_LLM_REGIONS = frozenset({"local", "tr"})

# Ödeme ortamları (ADR-0014 uygulaması).
_BILLING_ENVS = frozenset({"sandbox", "live"})


# Yerel `.env` dosyasının yolu. Testler ve E2E bunu BOŞ geçerek dosyayı devre
# dışı bırakır: geliştiricinin `.env`i gerçek sağlayıcı anahtarları taşır ve
# okunması, bir testin dış servise çıkması demektir (tek tek alan ezmek yetmez,
# yeni eklenen her anahtar aynı deliği yeniden açar).
_ENV_FILE = os.environ.get("TENDERIQ_ENV_FILE", ".env") or None


class Environment(StrEnum):
    """Çalışma ortamları."""

    DEVELOPMENT = "development"
    STAGING = "staging"
    PRODUCTION = "production"


class Settings(BaseSettings):
    """Merkezî ayarlar. Alanlar env değişkenlerinden (case-insensitive) okunur."""

    model_config = SettingsConfigDict(
        env_file=_ENV_FILE,
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # ── Uygulama ─────────────────────────────────────────────────────────────
    project_name: str = "TenderIQ"
    environment: Environment = Environment.DEVELOPMENT
    debug: bool = False
    api_v1_prefix: str = "/api/v1"
    # NoDecode: pydantic-settings'in env değerini JSON olarak çözmesini engeller;
    # ham string aşağıdaki _split_cors_origins validator'üne gider (virgülle ayrılır).
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:3000"]

    # ── Veri katmanı ─────────────────────────────────────────────────────────
    # Uygulama (api/worker) bağlantısı: RLS'ye TABİ, süper-kullanıcı OLMAYAN rol.
    database_url: str = "postgresql+psycopg://tenderiq_app:tenderiq_app@localhost:5432/tenderiq"
    # Migration/DDL için ayrıcalıklı bağlantı (owner/superuser). Boşsa database_url kullanılır.
    database_admin_url: str | None = None
    redis_url: str = "redis://localhost:6379/0"

    # ── Nesne depolama (Cloudflare R2 / S3) ──────────────────────────────────
    object_storage_endpoint_url: str | None = None
    object_storage_bucket: str | None = None
    object_storage_access_key_id: str | None = None
    object_storage_secret_access_key: str | None = None
    object_storage_region: str = "auto"

    # ── LLM (Sprint 2.2: çıkarım ajanları, §6.7–6.9) ─────────────────────────
    # "anthropic" (ANTHROPIC_API_KEY zorunlu; production birincil) | "ollama"
    # (yerel model, http://localhost:11434 — anahtarsız dev/ucuz iterasyon,
    # golden-set kalite kapısı yine Claude ile ölçülür) | "none" (ajanlar devre
    # dışı — extracting fazı 2.1 iskelet davranışına düşer; testler/CI).
    llm_provider: str = "anthropic"
    # ── Veri ikametgâhı (ADR-0013) ────────────────────────────────────────────
    # Sağlayıcının işleme bölgesi. Hukuki metinler bu beyandan beslenir
    # (apps/web `legal.config.ts → regions.llm`), yani buradaki değer bir
    # yapılandırma ayrıntısı değil, MÜŞTERİYE VERİLEN BEYANDIR.
    # "local" = süreç/ağ içinde (Ollama); yurt dışı sayılmaz.
    llm_region: str = "local"
    # Yurt dışına aktarıma izin var mı. False iken yurt dışı bir bölgeyle açılış
    # REDDEDİLİR: "veriniz yurt dışına çıkmaz" taahhüdü veren bir kurulumda
    # yanlış bir LLM_PROVIDER değeri sessizce aktarım başlatamamalıdır. Aktarımın
    # hukuki dayanağı standart sözleşmedir (ADR-0013); bu bayrak o dayanağın
    # kurulmadığı kurulumlar için yapısal kilittir.
    llm_allow_cross_border: bool = True
    anthropic_api_key: str | None = None
    llm_primary_model: str = "claude-opus-4-8"
    # Non-streaming güvenli tavan (SDK HTTP zaman aşımı sınırının altında).
    llm_max_output_tokens: int = 16000
    # Şema zorlaması: şemaya uymayan çıktı hata geri bildirimiyle yeniden istenir;
    # bu tavan aşılırsa çıkarım hatayla biter (Celery faz retry'ı devralır).
    llm_schema_max_attempts: int = 3
    # ── LLM maliyet ölçümü ve tavanı (J.6) ──────────────────────────────────
    # Fiyat tablosu YAPILANDIRMADIR; kodda rakam yok (bkz. llm/pricing.py).
    # Göreli yol depo köküne göre çözülür.
    llm_pricing_path: str = "config/llm-pricing.json"
    # LLM_PROVIDER=recorded için kayıtlı yanıt dosyası (llm/recorded.py; depo köküne göre).
    llm_recorded_path: str = "config/llm-kayitli/yesilvadi-idari-sartname.json"
    # USD→TL kuru. TANIMSIZ ise maliyet HESAPLANMAZ ve kayıtlar
    # `pricing_status="no_fx_rate"` ile işaretlenir — 0 TL yazmak tavanı
    # sessizce sonsuz yapardı.
    llm_usd_try_rate: float | None = None
    # Kurun EN SON ne zaman elle güncellendiği (YYYY-AA-GG). Kur statiktir ve
    # otomatik çekilmez (dış servis bağımlılığı bilinçli olarak eklenmedi);
    # bunun bedeli kurun sessizce bayatlamasıdır. Tarih, bayatlığı ÖLÇÜLEBİLİR
    # kılar: yazılmazsa kurun ne kadar eski olduğu bilinemez ve tavan, gerçekte
    # olduğundan düşük bir TL karşılığıyla hesaplanır.
    llm_usd_try_rate_date: str | None = None
    # Bayatlık eşiği (gün). Aşılırsa açılışta uyarı + `ops` metriği üretilir;
    # iş DURDURULMAZ (bayat kur, kur olmamasından iyidir). 30 gün: TL'nin
    # oynaklığında bir aydan eski kur tavanı belirgin şekilde yanıltır.
    llm_usd_try_rate_max_age_days: int = 30
    # Bir işin kabulünde REZERVE edilen muhafazakâr tutarın SABİT bileşeni (TL).
    # Gerçek maliyet iş bitince yazılır; rezervasyon yalnız eşzamanlı işlerin
    # tavanı BİRLİKTE aşmasını engeller. Aşım (eşzamanlılık × tahmin) ile
    # sınırlıdır — bu yüzden tahmin gerçek maliyetin ALTINDA kalmamalıdır.
    #
    # Taban, doküman boyutundan BAĞIMSIZ olan kısmı karşılar: dört çıkarım
    # ajanı, her biri `retrieval_agent_context_limit` kadar chunk bağlam alır
    # (tavanlı → doküman büyüdükçe BÜYÜMEZ). Tur 15'te gerçek şartnamelerle
    # ölçüldü: bu sabit kısım tek başına ~5 TL (bkz. docs/ops/maliyet-tavani.md).
    llm_job_reservation_try: float = 5.0
    # Rezervasyonun DEĞİŞKEN bileşeni: sayfa başına TL. Sayfa sayısıyla
    # ölçeklenen şey bağlam değil BULGU sayısıdır — çıktı token'ları ve
    # compliance isteminin gereksinim listesi. Tur 15 ölçümü: 12 sayfalık
    # sözleşme ~10 TL, 29 sayfalık teknik şartname ~25 TL.
    llm_job_reservation_page_try: float = 0.6
    # Rezervasyon tavanı (TL): sayfa sayısı patolojik olduğunda (yanlış
    # ayrıştırılmış doküman) rezervasyonun kiracıyı kendi bütçesinden tamamen
    # kilitlemesini engeller. Gerçek maliyet zaten iş bitince yazılır.
    llm_job_reservation_max_try: float = 60.0
    # Rezervasyon TTL'i (sn). En uzun işten güvenli marjla uzun olmalı: Celery
    # sert zaman tavanı 30 dk, bu yüzden 2 katı. Kısa olursa hâlâ koşan bir iş
    # rezervasyonunu kaybeder ve tavan birlikte aşılabilir; uzun olursa çöken
    # bir worker kiracıyı gereksiz uzun süre kilitler.
    llm_reservation_ttl_seconds: int = 3600
    # Yumuşak eşik: bu oranı aşınca uyarı/bildirim (reddetme YOK).
    llm_budget_soft_threshold: float = 0.8
    # Ollama (yerel sağlayıcı): OpenAI/Anthropic'ten farklı olarak API anahtarı
    # yoktur; şema zorlaması `format=<json-schema>` ile (structured outputs).
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "qwen2.5:7b-instruct-q5_K_M"
    # Ollama bağlam penceresi (num_ctx): getirilen bağlam + üretim tavanı
    # (num_predict) bu pencereye sığmalıdır; aşarsa Ollama istemi sessizce KIRPAR
    # → model kaynağı göremez → grounding çöker. 8192, q5 modelle 8GB VRAM'e
    # sığar; ajan bağlam tavanı bu pencereye göre otomatik ayarlanır
    # (effective_agent_context_limit → num_ctx=8192, num_predict=4096 ⇒ ~6 chunk).
    ollama_num_ctx: int = 8192
    # Ollama'nın tek çağrıda üreteceği azami token. Claude tavanı (16000) yerel
    # modelde laptop GPU'da dakikalarca sürer ve küçük modelin "başıboş" üretime
    # (JSON dizisini kapatmayıp token tavanına kadar doldurma) girmesine yol açar;
    # 4096 tipik çıkarım çıktısına yeter ve çağrı süresini sınırlar (§6.8).
    ollama_num_predict: int = 4096
    # NVIDIA NIM (OpenAI-uyumlu bulut, integrate.api.nvidia.com): ücretsiz güçlü
    # modeller (qwen3.5, llama-3.3...) — yerel qwen2.5:7b'ye göre çok daha yüksek
    # Türkçe + grounding kalitesi. Şema zorlaması response_format=json_schema ile
    # (geniş bağlam penceresi → effective_agent_context_limit KISMAZ; 12 aynen).
    # KVKK: BULUT sağlayıcı — doküman içeriği NVIDIA'ya gider (bkz. _log_retention_posture).
    nvidia_api_key: str | None = None
    nvidia_base_url: str = "https://integrate.api.nvidia.com/v1"
    # qwen/qwen3.5-122b-a10b 2026-09-25'te NIM'de 410 Gone (end of life);
    # halef aynı sınıf MoE (docs/ops/DURUM.md §1.4).
    nvidia_model: str = "nvidia/nemotron-3-super-120b-a12b"
    nvidia_max_output_tokens: int = 4096

    # ── Gözlemlenebilirlik ────────────────────────────────────────────────────
    # Langfuse (Sprint 2.4, §6.11): anahtarlar boşsa LLM tracing tamamen no-op
    # (langfuse hiç import edilmez). Doldurulunca her LLM çağrısı trace edilir
    # (model, gecikme, token). `uv sync --extra langfuse` ile kurulur.
    langfuse_public_key: str | None = None
    langfuse_secret_key: str | None = None
    langfuse_host: str | None = None
    # KVKK / zero-retention (§10.3): getirilen bağlam DOKÜMAN İÇERİĞİDİR. Varsayılan
    # False → Langfuse'a yalnız metadata (model/token/gecikme) gider, istem/çıktı
    # GİTMEZ. Yalnız SELF-HOSTED Langfuse'da True yapılmalıdır (içerik dışarı sızmasın).
    langfuse_capture_io: bool = False
    sentry_dsn: str | None = None
    # Operasyon metrikleri ucu (`GET /ops/metrics`, J.4). Boşsa uç 404 döner —
    # yani kapalı bir kurulumda varlığı bile sızmaz. Doldurulunca yalnız bu
    # token'la (Bearer) erişilir; kiracı verisi DEĞİL, toplam sayaç döndürür.
    # Üretim: `openssl rand -hex 32`.
    ops_metrics_token: str | None = None
    # Ucun varsayılan pencere genişliği (dakika); istek `?window=` ile daraltabilir.
    ops_metrics_window_minutes: int = 60

    # ── Kimlik ────────────────────────────────────────────────────────────────
    auth_secret: str | None = None
    # Erişim token'ı KISA ömürlüdür (J.2 madde 4): çalınsa bile pencere dardır.
    # Oturum, her kullanımda rotasyona uğrayan refresh token ile sessizce
    # sürdürülür (services.refresh_tokens) — kullanıcı süreyi hiç hissetmez.
    #
    # 15 dk, yalnız hırsızlık penceresi için değil YETKİ İPTALİ için seçildi:
    # rol ve kiracı token'ın İÇİNDE taşınır, yani bir üyeyi org'dan çıkarmak veya
    # yönetici yetkisini almak ancak token dolunca fiilen etkili olur. Bu süre
    # "iptal ne kadar gecikir"in üst sınırıdır; DB'ye her istekte bakmanın
    # (istek başına ekstra sorgu) makul alternatifidir.
    access_token_expire_minutes: int = 15
    # Refresh token ömrü: kullanıcı bu süre boyunca yeniden giriş yapmadan
    # oturumunu sürdürebilir (tek-kullanım + rotasyon + reuse-detection; Redis).
    refresh_token_expire_days: int = 30
    # Aynı refresh token'la gelen EŞZAMANLI yenilemelerin hırsızlık sayılmadığı
    # pencere. Tek sayfa yüklemesi çok sayıda paralel istek üretir ve access
    # token dolmuşsa hepsi aynı anda yenileme ister; bu meşru eşzamanlılık
    # aileyi iptal ettirmemelidir. 0 = tolerans yok (en katı; her tekrar reuse
    # sayılır). Asıl savunma kısa TTL + rotasyon + aile iptalidir.
    refresh_reuse_grace_seconds: int = 10

    # ── E-posta / hesap doğrulama (Sprint 3.3-D) ─────────────────────────────
    # "logging" (dev/varsayılan: e-posta gerçekten gönderilmez, gövde+bağlantı
    # loglanır) | gerçek sağlayıcı (Resend/Postmark/SES — anahtarla, prod). Bağlantı
    # ve tek-kullanımlık token'lar sağlayıcıdan bağımsız çalışır (seam).
    # "logging" (dev: göndermez, gövdeyi loglar) | "memory" (testler) |
    # "resend" (gerçek gönderim). Production'da "logging" yasaktır.
    email_provider: str = "logging"
    resend_api_key: str | None = None
    # Resend webhook imza sırrı (bounce/complaint). Boşsa webhook ucu 404 döner —
    # yapılandırılmamış bir kurulumda ucun varlığı bile sızmaz.
    resend_webhook_secret: str | None = None
    email_from: str = "no-reply@tenderiq.local"
    # E-postadaki doğrulama/sıfırlama bağlantılarının işaret ettiği web tabanı.
    app_base_url: str = "http://localhost:3000"
    # ── Kayıt modu ────────────────────────────────────────────────────────────
    # "open": herkes hesap açabilir · "invite_only": yalnız davetle katılım
    # (kayıt ucu 403 döner, davet akışı çalışmaya devam eder) · "waitlist":
    # kayıt talebi listeye alınır, hesap açılmaz. Üçü de çalışır durumdadır;
    # ürünü kapalı betaya geri almak kod değişikliği gerektirmez.
    signup_mode: str = "open"
    # Tek kullanımlık ("disposable") e-posta alan adlarıyla kayıt engellenir mi.
    # Ücretsiz kota OCR+LLM maliyeti ürettiği için, atılabilir adresle sınırsız
    # hesap açmak doğrudan para kaybıdır.
    block_disposable_email_domains: bool = True
    # Yerleşik listeye eklenecek alan adları (virgülle ayrılmış).
    extra_disposable_email_domains: Annotated[list[str], NoDecode] = []
    # Maliyet doğuran işlemler (doküman yükleme → OCR + LLM) e-posta SAHİPLİĞİ
    # kanıtı ister. Kapalıyken herkes başkasının adresiyle hesap açıp ücretsiz
    # kotayı harcayabilir; okuma yolları etkilenmez (doğrulanmamış kullanıcı
    # davet edildiği org'da veriyi görebilir). Production'da açık olmak zorundadır.
    require_verified_email: bool = False
    email_verify_token_ttl_hours: int = 24
    password_reset_token_ttl_hours: int = 1
    # Üye daveti bağlantısının geçerlilik süresi (Sprint 3.3-E-2). Doğrulama/sıfırlama
    # token'larından daha uzun: davet edilen kişi hemen yanıt vermeyebilir.
    invitation_token_ttl_hours: int = 72
    # Organizasyon başına saatlik davet tavanı: her davet dışarıya e-posta gönderir.
    invitation_rate_limit_per_hour: int = 50

    # ── Ödeme / abonelik (Sprint 3.3-B) ──────────────────────────────────────
    # "manual" (dev/varsayılan): harici ağ geçidi yok — yükseltme test modunda
    # ANINDA etkinleşir. Webhook yolu yine gerçektir (HMAC-SHA256 imzalı + idempotent),
    # böylece gerçek sağlayıcı entegrasyonunun imza/idempotency mantığı test edilir.
    # "iyzico"/"paytr"/"stripe": gerçek sağlayıcı — sandbox/canlı anahtarlarla aynı
    # BillingProvider seam'ine takılır (anahtarlar geldiğinde etkinleşir).
    billing_provider: str = "manual"
    # Webhook imza doğrulama sırrı (HMAC-SHA256, ham gövde üzerinde). Gerçek
    # sağlayıcıda sağlayıcının webhook sırrı; "manual" sağlayıcı da bununla imzalar.
    billing_webhook_secret: str | None = None
    # ── iyzico (ADR-0014: abonelik sağlayıcı tarafında) ──────────────────────
    iyzico_api_key: str | None = None
    iyzico_secret_key: str | None = None
    # ── Ödeme ortamı ─────────────────────────────────────────────────────────
    # "sandbox" (varsayılan) | "live". Taban adres BURADAN türetilir; adaptör
    # kendi başına üretim tabanını seçemez.
    #
    # İki yönlü tuzak var, ikisi de sessiz: (1) production'da sandbox kalırsa
    # gerçek para HİÇ tahsil edilmez ve bu ancak ay sonunda fark edilir;
    # (2) geliştirme/staging'de live'a kayılırsa GERÇEK KART çekilir. Bu yüzden
    # "live" tek başına yetmez, ayrıca açık onay bayrağı ister.
    billing_env: str = "sandbox"
    # "live" seçildiğinde ayrıca true olmalıdır. Tek bir env değişkeninin yanlış
    # kopyalanması gerçek para hareketine yol açmasın diye ikinci kapı.
    billing_live_confirmed: bool = False
    # Ödeme sonrası kullanıcının döneceği adres.
    iyzico_callback_url: str = "http://localhost:3000/usage"
    # Plan kademesi → iyzico ödeme planı referans kodu ("pro=abc,enterprise=def").
    # Kademe adını sağlayıcıya doğrudan göndermeyiz; eşleme yapılandırmadan gelir.
    iyzico_plan_codes: Annotated[dict[str, str], NoDecode] = {}

    # ── Yükleme sınırları (Sprint 1.1 güvenlik) ──────────────────────────────
    upload_max_size_bytes: int = 100 * 1024 * 1024  # 100 MB; ileride plan kotasına bağlanır
    upload_pending_ttl_hours: int = 24  # yarım kalan yüklemeler bu süreden sonra failed olur
    # Depolama kotasında yumuşak eşik: bu oranı aşınca uyarı + bildirim
    # (reddetme YOK). Kullanıcı dolmadan ÖNCE haberdar olmalı; kotanın
    # dolduğunu ilk kez bir ret ekranında öğrenmek kötü bir deneyimdir.
    storage_soft_threshold: float = 0.8

    # ── Veri saklama / kalıcı silme (KVKK, §8.3 · Faz 4) ─────────────────────
    # Yumuşak silinen ihale/doküman bu süre sonunda KALICI olarak silinir (DB
    # satırları + nesne depolamadaki dosyalar). Pencere "geri al" içindir; KVKK
    # silme talebinde makul süre sınırı olduğundan sınırsız uzatılmamalıdır.
    data_retention_days: int = 30

    # ── Oran sınırlama (login/register brute-force) ──────────────────────────
    auth_rate_limit_attempts: int = 5  # e-posta başına pencere içi deneme
    auth_rate_limit_ip_attempts: int = 20  # IP başına (ofis NAT'ı için daha gevşek)
    auth_rate_limit_window_seconds: int = 300
    # Güvenilir ters-proxy sayısı: X-Forwarded-For'un SONDAN kaç girdisinin güvenilir
    # altyapı (Next proxy'si / LB) tarafından eklendiği. 0 = XFF yok sayılır (soket
    # IP'si kullanılır). Web istekleri her zaman Next proxy'sinden geldiği için
    # compose'da api servisine 1 verilir; önüne LB eklenirse artırılır (J.1).
    trusted_proxy_count: int = 0

    # ── Parsing (Sprint 1.2 hibrit hat, ADR-0011) ────────────────────────────
    # EasyOCR dil listesi (virgülle ayrılmış env: PARSING_OCR_LANGUAGES=tr,en).
    parsing_ocr_languages: Annotated[list[str], NoDecode] = ["tr", "en"]

    # ── İndeksleme (Sprint 1.3: chunking + embedding, §6.3–6.5, ADR-0008) ───
    # Chunk sınırları karakter cinsindendir; varsayılanlar
    # tenderiq_core.indexing.chunking ile aynıdır (~400-600 token hedefi).
    indexing_chunk_max_chars: int = 1800
    indexing_chunk_overlap_chars: int = 200
    # "local" (BGE-M3, süreç içi) | "managed" (ADR-0008 yükseltme yolu, henüz yok).
    embedding_provider: str = "local"
    embedding_model: str = "BAAI/bge-m3"
    # DB'deki vector kolonuyla SÖZLEŞMELİ boyut (migration 0006): birlikte değişir.
    embedding_dim: int = 1024
    embedding_batch_size: int = 16

    # ── Getirim (Sprint 2.1: hibrit getirim + reranker, §6.6, ADR-0012) ─────
    retrieval_semantic_top_k: int = 24  # pgvector cosine aday sayısı
    retrieval_keyword_top_k: int = 24  # BM25 aday sayısı
    retrieval_rrf_k: int = 60  # Reciprocal Rank Fusion sabiti (literatür varsayılanı)
    retrieval_rerank_candidates: int = 32  # cross-encoder'a giden en fazla aday
    retrieval_top_n: int = 8  # tek sorgunun döndürdüğü sonuç sayısı
    # Ajan başına bağlam tavanı (sorgu birleşimi sonrası). Ollama'da bu değer
    # num_ctx'e sığacak şekilde otomatik kısılır (effective_agent_context_limit,
    # §6.9) — geniş-pencereli Claude için 12 aynen kullanılır.
    retrieval_agent_context_limit: int = 12
    # "local" (CrossEncoder; sentence-transformers = kök `embedding` grubu) | "none"
    # (reranker atlanır, RRF sırası korunur — hafif ortamlar/testler için).
    retrieval_reranker_provider: str = "local"
    retrieval_reranker_model: str = "BAAI/bge-reranker-v2-m3"

    @field_validator("iyzico_plan_codes", mode="before")
    @classmethod
    def _split_plan_codes(cls, value: object) -> object:
        """``pro=abc,enterprise=def`` biçimini sözlüğe çevirir."""
        if not isinstance(value, str):
            return value
        codes: dict[str, str] = {}
        for pair in value.split(","):
            if "=" not in pair:
                continue
            tier, _, code = pair.partition("=")
            if tier.strip() and code.strip():
                codes[tier.strip()] = code.strip()
        return codes

    @field_validator(
        "cors_origins",
        "parsing_ocr_languages",
        "extra_disposable_email_domains",
        mode="before",
    )
    @classmethod
    def _split_csv_list(cls, value: object) -> object:
        """Virgülle ayrılmış env değerini (JSON değil, düz string) listeye ayrıştırır."""
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @field_validator("llm_usd_try_rate", mode="before")
    @classmethod
    def _blank_rate_is_unset(cls, value: object) -> object:
        """`.env.example`teki `LLM_USD_TRY_RATE=` boş satırı "tanımsız" demektir.

        Belgelenen davranış budur (açılışta uyarı, harcama 0 TL sayılır); ama
        pydantic boş dizeyi float'a çeviremediği için ayarlar hiç yüklenmiyor ve
        `cp .env.example .env` sonrası her test toplanmadan düşüyordu.
        """
        if isinstance(value, str) and value.strip() == "":
            return None
        return value

    @model_validator(mode="after")
    def _enforce_production_hardening(self) -> Self:
        """Production'da güvensiz varsayılanlarla açılışı engeller (fail-fast).

        Dev varsayılanları (``manual`` ödeme, ``logging`` e-posta) production'da
        SESSİZCE bozulur: uygulama sağlıklı görünür ama kimse hesabını doğrulayamaz
        veya parolasını sıfırlayamaz, ve plan yükseltmesi ödeme almadan etkinleşir.
        Bu yüzden açılışta reddedilirler.
        """
        if self.environment is Environment.PRODUCTION:
            if not self.auth_secret or len(self.auth_secret) < MIN_AUTH_SECRET_LENGTH:
                raise ValueError(
                    "Production'da AUTH_SECRET zorunludur ve en az "
                    f"{MIN_AUTH_SECRET_LENGTH} karakter olmalıdır "
                    "(`openssl rand -base64 32` ile üretin)."
                )
            if self.debug:
                raise ValueError("Production'da DEBUG=true olamaz.")
            if self.billing_provider == "manual":
                raise ValueError(
                    "Production'da BILLING_PROVIDER=manual olamaz: test-modu sağlayıcı "
                    "ödeme almadan planı ANINDA etkinleştirir (herhangi bir org yöneticisi "
                    "kendine kurumsal plan verebilir). Gerçek sağlayıcıyı bağlayın."
                )
            if not self.require_verified_email:
                raise ValueError(
                    "Production'da REQUIRE_VERIFIED_EMAIL=false olamaz: doğrulanmamış "
                    "bir e-postayla açılan hesap, doküman yükleyerek OCR/LLM maliyeti "
                    "üretebilir ve adresin sahibi bundan habersizdir."
                )
            if self.llm_provider == "none":
                raise ValueError(
                    "Production'da LLM_PROVIDER=none olamaz: belgeler 'incelemeye hazır' "
                    "görünür ama HİÇ analiz edilmez; boş bulgu listesi kullanıcıya 'sorun "
                    "yok' diye okunur. Gerçek bir sağlayıcı seçin."
                )
            if self.email_provider == "logging":
                raise ValueError(
                    "Production'da EMAIL_PROVIDER=logging olamaz: e-posta gönderilmez "
                    "(doğrulama/parola sıfırlama/davet akışları sessizce çalışmaz) ve "
                    "bağlantılar token'larıyla birlikte loglara yazılır."
                )
            if self.email_provider == "memory":
                raise ValueError(
                    "Production'da EMAIL_PROVIDER=memory olamaz: mesajlar süreç belleğinde "
                    "birikir ve HİÇ gönderilmez. `logging`den daha sinsidir — log'a bile "
                    "düşmez, yani kimse fark etmez. Ayrıca test gelen-kutusu ucunu açar."
                )
        return self

    @model_validator(mode="after")
    def _enforce_recorded_llm_dev_only(self) -> Self:
        """Kayıtlı yanıt kipi yalnız development'ta: staging/production'da gerçek analiz
        yerine kayıttan bulgu üretmek, sağlıklı görünen ama müşterinin belgesini hiç
        okumayan bir ürün demektir."""
        if self.llm_provider == "recorded" and self.environment is not Environment.DEVELOPMENT:
            raise ValueError(
                "LLM_PROVIDER=recorded yalnız ENVIRONMENT=development'ta açılabilir "
                "(kayıtlı yanıtlar müşteri belgesini okumaz)."
            )
        return self

    @model_validator(mode="after")
    def _enforce_billing_env(self) -> Self:
        """Ödeme ortamının iki yönlü sessiz tuzağını açılışta kapatır."""
        if self.billing_env not in _BILLING_ENVS:
            raise ValueError(
                f"BILLING_ENV '{self.billing_env}' geçersiz; {sorted(_BILLING_ENVS)} olmalı."
            )
        if self.billing_env == "live" and not self.billing_live_confirmed:
            raise ValueError(
                "BILLING_ENV=live için BILLING_LIVE_CONFIRMED=true zorunludur: canlı ödeme "
                "ortamı tek bir env değişkeninin yanlış kopyalanmasıyla açılmamalıdır."
            )
        if self.environment is Environment.PRODUCTION and self.billing_env != "live":
            raise ValueError(
                "Production'da BILLING_ENV=sandbox olamaz: gerçek para HİÇ tahsil edilmez "
                "ve bu ancak ay sonunda fark edilir."
            )
        return self

    @property
    def billing_is_live(self) -> bool:
        """Canlı ödeme ortamı mı (adaptörler taban adresi buradan seçer)."""
        return self.billing_env == "live"

    @model_validator(mode="after")
    def _enforce_data_residency(self) -> Self:
        """Yurt dışına aktarım kapalıyken yurt dışı bölgeyle açılışı engeller (ADR-0013).

        Kontrol production'a özgü DEĞİLDİR: "veri yurt dışına çıkmaz" taahhüdü
        veren bir kurulumun staging'i de o taahhüde tabidir ve asıl sızıntı
        riski, üretim benzeri veriyle koşan ara ortamlardadır.
        """
        if not self.llm_allow_cross_border and self.llm_region not in _DOMESTIC_LLM_REGIONS:
            raise ValueError(
                f"LLM_ALLOW_CROSS_BORDER=false iken LLM_REGION='{self.llm_region}' olamaz: "
                "bu kurulum yurt dışına aktarım yapmayacağını beyan ediyor. Yurt içi bir "
                f"sağlayıcı seçin ({', '.join(sorted(_DOMESTIC_LLM_REGIONS))}) veya aktarımın "
                "hukuki dayanağını kurup (ADR-0013: standart sözleşme) bayrağı açın."
            )
        sends_abroad = self.llm_provider == "anthropic" or (
            # Kendi barındırılan NIM olabilir; yalnız NVIDIA'nın bulut adresi yurt dışıdır.
            self.llm_provider == "nvidia" and "nvidia.com" in self.nvidia_base_url
        )
        if not self.llm_allow_cross_border and sends_abroad:
            raise ValueError(
                f"LLM_ALLOW_CROSS_BORDER=false iken LLM_PROVIDER='{self.llm_provider}' olamaz: "
                "bu sağlayıcı belge içeriğini yurt dışındaki API'sine gönderir; LLM_REGION "
                "beyanı bunu değiştirmez. LLM_PROVIDER=ollama kullanın veya aktarımın hukuki "
                "dayanağını kurup (ADR-0013) bayrağı açın."
            )
        return self

    @property
    def is_production(self) -> bool:
        """Ortam production mı."""
        return self.environment is Environment.PRODUCTION

    @property
    def migration_database_url(self) -> str:
        """Migration/DDL için ayrıcalıklı bağlantı (yoksa uygulama URL'ine düşer)."""
        return self.database_admin_url or self.database_url

    def effective_agent_context_limit(self) -> int:
        """Ajan başına bağlam tavanı — Ollama'da num_ctx'e sığacak şekilde kısılır (§6.9).

        Yerel modelin bağlam penceresi (num_ctx) küçüktür. Getirilen bağlam +
        üretim tavanı (num_predict) num_ctx'i aşarsa Ollama istemi SESSİZCE kırpar
        → model kaynağı göremez → grounding çöker. Bu yüzden Ollama sağlayıcıda
        bağlam tavanı, üretim tavanı ayrıldıktan sonra pencereye sığan chunk
        sayısına indirilir (Faz 2 kapısında gerçek şartnameyle doğrulandı: 12→6).
        Anthropic gibi geniş-pencereli sağlayıcılarda yapılandırılan değer aynen kullanılır.
        """
        if self.llm_provider != "ollama":
            return self.retrieval_agent_context_limit
        prompt_token_budget = max(1, self.ollama_num_ctx - self.ollama_num_predict)
        prompt_char_budget = prompt_token_budget * _OLLAMA_PROMPT_CHARS_PER_TOKEN
        fits = max(1, prompt_char_budget // self.indexing_chunk_max_chars)
        return min(self.retrieval_agent_context_limit, fits)


@lru_cache
def get_settings() -> Settings:
    """Önbelleğe alınmış tekil ayarlar örneği döndürür."""
    return Settings()
