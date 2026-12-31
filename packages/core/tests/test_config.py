"""Settings/config regresyon testleri."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from tenderiq_core.config import Settings


def test_cors_origins_parses_comma_separated_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Virgülle ayrılmış `CORS_ORIGINS` env'den liste olarak okunur.

    Regresyon: pydantic-settings, `list[str]` alanını env'den önce JSON olarak
    çözmeye çalışıyordu; `.env`'deki `CORS_ORIGINS=http://localhost:3000` düz
    string'inde `get_settings()` çöküyordu. `NoDecode` + `_split_cors_origins`
    ile giderildi (config.py).
    """
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:3000, https://app.tenderiq.co")
    settings = Settings(_env_file=None)  # gerçek .env'i yükleme, yalnızca env'i oku
    assert settings.cors_origins == ["http://localhost:3000", "https://app.tenderiq.co"]


def test_cors_origins_default_when_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    """Env'de tanımlı değilse varsayılan tek-elemanlı liste kullanılır."""
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    settings = Settings(_env_file=None)
    assert settings.cors_origins == ["http://localhost:3000"]


def test_parsing_ocr_languages_parses_comma_separated_env(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """`PARSING_OCR_LANGUAGES=tr, en ,de` → ["tr", "en", "de"] (CSV, JSON değil)."""
    monkeypatch.setenv("PARSING_OCR_LANGUAGES", "tr, en ,de")
    settings = Settings(_env_file=None)
    assert settings.parsing_ocr_languages == ["tr", "en", "de"]


def test_parsing_ocr_languages_default(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("PARSING_OCR_LANGUAGES", raising=False)
    settings = Settings(_env_file=None)
    assert settings.parsing_ocr_languages == ["tr", "en"]


def test_production_requires_strong_auth_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    """Production, AUTH_SECRET eksik ya da kısayken açılışı reddeder (fail-fast)."""
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("DEBUG", "false")
    monkeypatch.delenv("AUTH_SECRET", raising=False)
    with pytest.raises(ValidationError, match="AUTH_SECRET"):
        Settings(_env_file=None)

    monkeypatch.setenv("AUTH_SECRET", "kisa-sir")
    with pytest.raises(ValidationError, match="AUTH_SECRET"):
        Settings(_env_file=None)


def test_production_rejects_debug(monkeypatch: pytest.MonkeyPatch) -> None:
    """Production'da DEBUG=true açılışı engeller."""
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("AUTH_SECRET", "x" * 32)
    monkeypatch.setenv("DEBUG", "true")
    with pytest.raises(ValidationError, match="DEBUG"):
        Settings(_env_file=None)


def _harden(monkeypatch: pytest.MonkeyPatch) -> None:
    """Production açılışının gerektirdiği asgari ayar kümesi."""
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("AUTH_SECRET", "x" * 32)
    monkeypatch.setenv("DEBUG", "false")
    monkeypatch.setenv("BILLING_PROVIDER", "iyzico")
    monkeypatch.setenv("EMAIL_PROVIDER", "resend")
    monkeypatch.setenv("REQUIRE_VERIFIED_EMAIL", "true")
    monkeypatch.setenv("BILLING_ENV", "live")
    monkeypatch.setenv("BILLING_LIVE_CONFIRMED", "true")


def test_production_boots_with_hardened_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    """Sertleştirilmiş ayarlarla production açılışı sorunsuz."""
    _harden(monkeypatch)
    settings = Settings(_env_file=None)
    assert settings.is_production


def test_production_rejects_manual_billing(monkeypatch: pytest.MonkeyPatch) -> None:
    """Test-modu ödeme sağlayıcısı production'da açılışı engeller.

    ``manual`` sağlayıcı ödeme almadan planı anında etkinleştirir; production'da
    kalırsa herhangi bir org yöneticisi kendine kurumsal plan verebilir.
    """
    _harden(monkeypatch)
    monkeypatch.setenv("BILLING_PROVIDER", "manual")
    with pytest.raises(ValidationError, match="BILLING_PROVIDER"):
        Settings(_env_file=None)


def test_production_rejects_logging_email(monkeypatch: pytest.MonkeyPatch) -> None:
    """Dev e-posta seam'i production'da açılışı engeller (sessizce gönderim yapmaz)."""
    _harden(monkeypatch)
    monkeypatch.setenv("EMAIL_PROVIDER", "logging")
    with pytest.raises(ValidationError, match="EMAIL_PROVIDER"):
        Settings(_env_file=None)


def test_agent_context_limit_anthropic_kullanilmaz_degisiklik() -> None:
    """Anthropic (geniş pencere): yapılandırılan bağlam tavanı aynen kullanılır."""
    settings = Settings(
        _env_file=None,
        llm_provider="anthropic",
        retrieval_agent_context_limit=12,
    )
    assert settings.effective_agent_context_limit() == 12


def test_agent_context_limit_ollama_num_ctx_e_kisilir() -> None:
    """Ollama: bağlam tavanı num_ctx'e sığacak chunk sayısına kısılır (sessiz kırpma önlenir, §6.9).

    Regresyon (Faz 2 kapısı): num_ctx=8192 + num_predict=4096 + chunk=1800 karakter
    ile 12 chunk (~7k token) istemi 8192'yi taşırıp Ollama'nın istemi kırpmasına
    ve grounding'in çökmesine yol açıyordu; tavan (8192-4096)*3//1800 = 6'ya iner.
    """
    settings = Settings(
        _env_file=None,
        llm_provider="ollama",
        retrieval_agent_context_limit=12,
        ollama_num_ctx=8192,
        ollama_num_predict=4096,
        indexing_chunk_max_chars=1800,
    )
    assert settings.effective_agent_context_limit() == 6


def test_agent_context_limit_ollama_genis_pencere_kismaz() -> None:
    """Ollama'da pencere yeterince genişse yapılandırılan değer korunur (gereksiz kısma yok)."""
    settings = Settings(
        _env_file=None,
        llm_provider="ollama",
        retrieval_agent_context_limit=12,
        ollama_num_ctx=32768,
        ollama_num_predict=4096,
        indexing_chunk_max_chars=1800,
    )
    assert settings.effective_agent_context_limit() == 12


def test_production_rejects_unverified_email_uploads(monkeypatch: pytest.MonkeyPatch) -> None:
    """Doğrulanmamış e-postayla yükleme production'da açılışı engeller.

    Kapalıyken bir saldırgan başkasının adresiyle hesap açıp OCR/LLM maliyeti
    ürettirebilir; adresin sahibi yalnızca istemediği bir doğrulama e-postası alır.
    """
    _harden(monkeypatch)
    monkeypatch.setenv("REQUIRE_VERIFIED_EMAIL", "false")
    with pytest.raises(ValidationError, match="REQUIRE_VERIFIED_EMAIL"):
        Settings(_env_file=None)


def test_erisim_tokeni_kisa_omurlu() -> None:
    """Rol/kiracı token'ın İÇİNDE taşınır; ömrü yetki iptalinin gecikme tavanıdır."""
    assert Settings(_env_file=None).access_token_expire_minutes <= 15


def test_yurt_disi_aktarim_kapaliyken_yabanci_bolge_reddedilir(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """ "Veri yurt dışına çıkmaz" beyanı, yanlış sağlayıcıyla sessizce delinmemeli (ADR-0013)."""
    monkeypatch.setenv("LLM_ALLOW_CROSS_BORDER", "false")
    monkeypatch.setenv("LLM_REGION", "us-east-1")
    with pytest.raises(ValidationError, match="LLM_ALLOW_CROSS_BORDER"):
        Settings(_env_file=None)


@pytest.mark.parametrize("region", ["local", "tr"])
def test_yurt_ici_bolgeler_kapali_bayrakla_acilir(
    region: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("LLM_ALLOW_CROSS_BORDER", "false")
    monkeypatch.setenv("LLM_REGION", region)
    monkeypatch.setenv("LLM_PROVIDER", "ollama")

    assert Settings(_env_file=None).llm_region == region


@pytest.mark.parametrize("provider", ["anthropic", "nvidia"])
def test_aktarim_kapaliyken_bulut_saglayici_bolge_beyaniyla_gecemez(
    provider: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """LLM_REGION varsayılanı 'local'dir; bulut sağlayıcı bu beyanla kapıyı geçiyordu."""
    monkeypatch.setenv("LLM_ALLOW_CROSS_BORDER", "false")
    monkeypatch.setenv("LLM_PROVIDER", provider)

    with pytest.raises(ValidationError, match="LLM_PROVIDER"):
        Settings(_env_file=None)


def test_aktarim_kapaliyken_yurt_ici_nim_calisir(monkeypatch: pytest.MonkeyPatch) -> None:
    """Kendi barındırılan NIM yurt dışı değildir; kapı onu engellememeli."""
    monkeypatch.setenv("LLM_ALLOW_CROSS_BORDER", "false")
    monkeypatch.setenv("LLM_PROVIDER", "nvidia")
    monkeypatch.setenv("LLM_REGION", "tr")
    monkeypatch.setenv("NVIDIA_BASE_URL", "https://nim.ornek.com.tr/v1")

    assert Settings(_env_file=None).llm_provider == "nvidia"


def test_production_analizsiz_acilmaz(monkeypatch: pytest.MonkeyPatch) -> None:
    """LLM kapalıyken belge 'incelemeye hazır' ama bulgusuz görünür."""
    _harden(monkeypatch)
    monkeypatch.setenv("LLM_PROVIDER", "none")

    with pytest.raises(ValidationError, match="LLM_PROVIDER=none"):
        Settings(_env_file=None)


def test_aktarim_acikken_yabanci_bolge_serbest(monkeypatch: pytest.MonkeyPatch) -> None:
    """Dayanak kurulmuşsa (standart sözleşme) kilit devreye girmez."""
    monkeypatch.setenv("LLM_ALLOW_CROSS_BORDER", "true")
    monkeypatch.setenv("LLM_REGION", "us-east-1")

    assert Settings(_env_file=None).llm_region == "us-east-1"


# ── Ödeme ortamı kapısı (Tur 5) ──────────────────────────────────────────────


def test_live_ortami_ikinci_onay_ister(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tek bir env değişkeninin yanlış kopyalanması gerçek para hareketi açmamalı."""
    monkeypatch.setenv("BILLING_ENV", "live")
    monkeypatch.delenv("BILLING_LIVE_CONFIRMED", raising=False)

    with pytest.raises(ValidationError, match="BILLING_LIVE_CONFIRMED"):
        Settings(_env_file=None)


def test_production_sandboxta_kalamaz(monkeypatch: pytest.MonkeyPatch) -> None:
    """Sessiz tuzağın diğer yönü: gerçek para HİÇ tahsil edilmez."""
    _harden(monkeypatch)
    monkeypatch.setenv("BILLING_ENV", "sandbox")

    with pytest.raises(ValidationError, match="BILLING_ENV"):
        Settings(_env_file=None)


def test_gecersiz_ortam_adi_reddedilir(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("BILLING_ENV", "staging")

    with pytest.raises(ValidationError, match="BILLING_ENV"):
        Settings(_env_file=None)


def test_varsayilan_sandbox(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("BILLING_ENV", raising=False)
    monkeypatch.delenv("BILLING_LIVE_CONFIRMED", raising=False)

    assert Settings(_env_file=None).billing_is_live is False


def test_blank_usd_try_rate_means_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    """`.env.example`teki boş `LLM_USD_TRY_RATE=` ayarları düşürmemeli, tanımsız sayılmalı."""
    monkeypatch.setenv("LLM_USD_TRY_RATE", "")
    assert Settings(_env_file=None).llm_usd_try_rate is None


def test_usd_try_rate_parses_number(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_USD_TRY_RATE", "41.25")
    assert Settings(_env_file=None).llm_usd_try_rate == 41.25
