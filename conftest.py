"""Kök test yapılandırması: platform shim + paylaşılan entegrasyon fixture'ları."""

from __future__ import annotations

import asyncio
import os
import secrets
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# `.env` testlerde HİÇ okunmaz (gerçek anahtarlar taşır). Ayar modülü yolu import
# anında çözdüğü için bu satır her `tenderiq_core` importundan ÖNCE durmalıdır.
os.environ["TENDERIQ_ENV_FILE"] = ""
# Kabuktan miras kalan sağlayıcı anahtarları da düşürülür: `.env`i kapatmak,
# `export ANTHROPIC_API_KEY=...` yapılmış bir kabuğu korumaz.
for _key in (
    "ANTHROPIC_API_KEY",
    "NVIDIA_API_KEY",
    "RESEND_API_KEY",
    "RESEND_WEBHOOK_SECRET",
    "IYZICO_API_KEY",
    "IYZICO_SECRET_KEY",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "LANGFUSE_PUBLIC_KEY",
    "LANGFUSE_SECRET_KEY",
    "SENTRY_DSN",
    "OBJECT_STORAGE_ACCESS_KEY_ID",
    "OBJECT_STORAGE_SECRET_ACCESS_KEY",
):
    os.environ.pop(_key, None)

# Windows'ta psycopg async, ProactorEventLoop ile çalışmaz; selector şart.
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

PROJECT_ROOT = Path(__file__).resolve().parent

APP_ROLE = "tenderiq_app"
APP_PASSWORD = "tenderiq_app"
TEST_AUTH_SECRET = "test-secret-please-change-in-prod"


@contextmanager
def _external_database(server_url: str) -> Iterator[str]:
    """Hazır bir PostgreSQL sunucusunda koşuya özel, sonunda SİLİNEN veritabanı.

    Docker'sız geliştirme içindir. Yalnız kendi yarattığı veritabanına dokunur.
    """
    from sqlalchemy import create_engine, make_url, text

    name = f"tenderiq_test_{os.getpid()}_{secrets.token_hex(3)}"
    server = create_engine(server_url, isolation_level="AUTOCOMMIT")
    with server.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    try:
        yield make_url(server_url).set(database=name).render_as_string(hide_password=False)
    finally:
        with server.connect() as conn:
            conn.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
        server.dispose()


@contextmanager
def _container_database() -> Iterator[str]:
    """Varsayılan yol (CI): pgvector container'ı."""
    postgres_container = pytest.importorskip("testcontainers.postgres").PostgresContainer
    with postgres_container(
        "pgvector/pgvector:pg16",
        username="tenderiq",
        password="tenderiq",
        dbname="tenderiq",
        driver="psycopg",
    ) as postgres:
        yield postgres.get_connection_url()


@pytest.fixture(scope="session")
def app_database_url() -> Iterator[str]:
    """Entegrasyon testleri: PostgreSQL + migration + non-superuser app rolü.

    Migration'lar ayrıcalıklı rolle uygulanır; uygulama RLS'ye tabi `tenderiq_app`
    rolüyle bağlanır (bkz. ADR-0003). Süper-kullanıcı RLS'yi baypas ederdi.

    `TEST_DATABASE_SERVER_URL` (ayrıcalıklı rol, `postgresql+psycopg://…`) verilirse
    Docker yerine o sunucuda geçici bir veritabanı açılır.
    """
    from alembic import command
    from alembic.config import Config
    from sqlalchemy import create_engine, make_url, text

    from tenderiq_core.config import get_settings

    server_url = os.environ.get("TEST_DATABASE_SERVER_URL")
    database = _external_database(server_url) if server_url else _container_database()
    with database as admin_url:
        os.environ["DATABASE_ADMIN_URL"] = admin_url
        os.environ["DATABASE_URL"] = admin_url
        get_settings.cache_clear()

        cfg = Config(str(PROJECT_ROOT / "alembic.ini"))
        cfg.set_main_option("script_location", str(PROJECT_ROOT / "migrations"))
        command.upgrade(cfg, "head")

        admin_engine = create_engine(admin_url)
        with admin_engine.begin() as conn:
            # Rol sunucu genelindedir: paylaşılan sunucuda zaten var olabilir.
            role_exists = conn.execute(
                text("SELECT 1 FROM pg_roles WHERE rolname = :name"), {"name": APP_ROLE}
            ).scalar()
            if not role_exists:
                conn.execute(text(f"CREATE ROLE {APP_ROLE} LOGIN PASSWORD '{APP_PASSWORD}'"))
            conn.execute(text(f"GRANT USAGE ON SCHEMA public TO {APP_ROLE}"))
            conn.execute(
                text(
                    "GRANT SELECT, INSERT, UPDATE, DELETE "
                    f"ON ALL TABLES IN SCHEMA public TO {APP_ROLE}"
                )
            )
        admin_engine.dispose()

        app_url = (
            make_url(admin_url)
            .set(username=APP_ROLE, password=APP_PASSWORD)
            .render_as_string(hide_password=False)
        )
        try:
            yield app_url
        finally:
            for key in ("DATABASE_URL", "DATABASE_ADMIN_URL"):
                os.environ.pop(key, None)
            get_settings.cache_clear()


@pytest.fixture
def api_client(app_database_url: str) -> Iterator[TestClient]:
    """Uygulamayı (RLS'ye tabi app rolüyle) bir TestClient olarak sunar."""
    from tenderiq_core.config import get_settings

    os.environ["DATABASE_URL"] = app_database_url
    os.environ["AUTH_SECRET"] = TEST_AUTH_SECRET
    os.environ["OBJECT_STORAGE_BUCKET"] = "tenderiq-test"
    os.environ["OBJECT_STORAGE_ENDPOINT_URL"] = "http://localhost:9000"
    os.environ["OBJECT_STORAGE_ACCESS_KEY_ID"] = "test-key"
    os.environ["OBJECT_STORAGE_SECRET_ACCESS_KEY"] = "test-secret"
    # E-posta sağlayıcısı SABİTLENİR: `Settings` `.env`i de okur ve geliştirici
    # makinesinde gerçek bir sağlayıcı (resend) seçiliyse testler DIŞ SERVİSE
    # çıkar — yavaşlar, kota harcar ve ağ kesintisinde kırmızıya döner.
    # (Aynı gerekçe BILLING_PROVIDER için de geçerli; bkz. billing_client.)
    os.environ["EMAIL_PROVIDER"] = "memory"
    # Ödeme sağlayıcısı da SABİTLENİR (aynı gerekçe): gerçek bir sağlayıcı
    # seçiliyken testler ağ geçidine çıkmaya çalışırdı. `billing_client` bunu
    # "manual"e çevirerek test-modu semantiğini sınar; varsayılan "fake"
    # gerçek sağlayıcı semantiğini (plan webhook'la açılır) taklit eder.
    os.environ.setdefault("BILLING_PROVIDER", "fake")
    get_settings.cache_clear()

    # Oran sınırlama (rl:*), refresh token'lar (rt:* / rtfam:*) ve operasyon
    # metrikleri (ops:*) GERÇEK Redis'e yazılır ve TTL'lidir: önceki test
    # koşularından kalan anahtarlar kayıt/giriş uçlarını 429'a düşürebilir, token
    # durumunu kirletebilir veya SLO penceresine yabancı ölçüm sızdırabilir. Her
    # api_client kurulumunda yalnız bu ön-ekler temizlenir (başka veri silinmez).
    import redis as redis_sync

    try:
        redis_client = redis_sync.Redis.from_url(get_settings().redis_url)
        stale_keys = [
            key
            for pattern in ("rl:*", "rt:*", "rtfam:*", "rtused:*", "rtuser:*", "ott:*", "ops:*")
            for key in redis_client.scan_iter(pattern)
        ]
        if stale_keys:
            redis_client.delete(*stale_keys)
        redis_client.close()
    except redis_sync.RedisError:
        pass  # Redis yoksa app zaten ilk oran-sınırlı uçta hata verir

    from tenderiq_api.main import create_app

    with TestClient(create_app()) as client:
        yield client
    get_settings.cache_clear()
