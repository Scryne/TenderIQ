"""Ödeme yolunun yarış, sıra ve bitiş hâlleri: gerçek PostgreSQL ve Redis üzerinde."""

from __future__ import annotations

import asyncio
import os
import uuid
from collections.abc import Awaitable, Callable, Iterator
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from redis.asyncio import Redis
from sqlalchemy import create_engine as create_sync_engine
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

import tenderiq_worker.db as worker_db
from tenderiq_core.billing.fake import FakeBillingProvider
from tenderiq_core.billing.plans import PlanTier
from tenderiq_core.billing.provider import BillingError, ProviderSubscriptionState, WebhookEvent
from tenderiq_core.config import get_settings
from tenderiq_core.db import create_engine, create_session_factory
from tenderiq_core.db.tenant import set_tenant_context
from tenderiq_core.email import EmailMessage, MemoryEmailProvider
from tenderiq_core.models import Membership, Organization, Role, SubscriptionStatus
from tenderiq_core.services import (
    billing,
    budget_notifications,
    quota,
    storage_notifications,
)

pytestmark = pytest.mark.integration

NOW = datetime(2026, 12, 30, 12, tzinfo=UTC)


@pytest.fixture
def client(api_client: TestClient) -> Iterator[TestClient]:
    previous = os.environ.get("BILLING_PROVIDER")
    os.environ["BILLING_PROVIDER"] = "fake"
    get_settings.cache_clear()
    yield api_client
    if previous is None:
        os.environ.pop("BILLING_PROVIDER", None)
    else:
        os.environ["BILLING_PROVIDER"] = previous
    get_settings.cache_clear()


def _register(client: TestClient) -> tuple[uuid.UUID, uuid.UUID, str]:
    slug = f"odm-{uuid.uuid4().hex[:8]}"
    response = client.post(
        "/api/v1/auth/register",
        json={
            "org_name": slug,
            "org_slug": slug,
            "email": f"{slug}@org.com",
            "password": "sifre-12345",
        },
    )
    assert response.status_code == 201, response.text
    user = response.json()["user"]
    return uuid.UUID(user["tenant_id"]), uuid.UUID(user["id"]), slug


async def _in_tenant[T](tenant_id: uuid.UUID, action: Callable[[AsyncSession], Awaitable[T]]) -> T:
    engine = create_engine(get_settings())
    try:
        async with create_session_factory(engine)() as session, session.begin():
            await set_tenant_context(session, tenant_id)
            return await action(session)
    finally:
        await engine.dispose()


async def _state(tenant_id: uuid.UUID) -> tuple[PlanTier, SubscriptionStatus, str | None, bool]:
    async def read(session: AsyncSession) -> tuple[PlanTier, SubscriptionStatus, str | None, bool]:
        row = await quota.get_or_create_subscription(session, tenant_id)
        return row.plan, row.status, row.provider_subscription_id, row.cancel_at_period_end

    return await _in_tenant(tenant_id, read)


def _event(
    tenant_id: uuid.UUID,
    event_type: str,
    *,
    at: datetime = NOW,
    reference: str = "sub-1",
    plan: PlanTier | None = PlanTier.PRO,
    status: SubscriptionStatus = SubscriptionStatus.ACTIVE,
) -> WebhookEvent:
    return WebhookEvent(
        event_id=uuid.uuid4().hex,
        event_type=event_type,
        tenant_id=tenant_id,
        plan_tier=plan,
        status=status,
        occurred_at=at,
        provider_subscription_id=reference,
        current_period_end=at + timedelta(days=30),
    )


async def _apply(*events: WebhookEvent) -> list[str]:
    """Olayları AYNI ANDA, her biri kendi transaction'ında uygular."""
    engine = create_engine(get_settings())
    factory = create_session_factory(engine)
    redis = Redis.from_url(get_settings().redis_url)

    async def one(event: WebhookEvent) -> str:
        async with factory() as session, session.begin():
            return await billing.apply_webhook_event(session, redis, event, provider="fake")

    try:
        return list(await asyncio.gather(*(one(event) for event in events)))
    finally:
        await redis.aclose()
        await engine.dispose()


async def test_eszamanli_olaylarda_yeni_olan_kazanir(client: TestClient) -> None:
    """Bitiş işlenirken gelen ESKİ yenileme, commit'i bekleyip eski olduğunu görmeli."""
    tenant_id, _, _ = _register(client)
    await _apply(_event(tenant_id, "subscription.activated", at=NOW - timedelta(days=30)))
    engine = create_engine(get_settings())
    redis = Redis.from_url(get_settings().redis_url)
    try:
        async with create_session_factory(engine)() as session, session.begin():
            await billing.apply_webhook_event(
                session, redis, _event(tenant_id, "subscription.expired"), provider="fake"
            )
            await session.flush()
            late = asyncio.create_task(
                _apply(_event(tenant_id, "subscription.renewed", at=NOW - timedelta(minutes=1)))
            )
            await asyncio.sleep(0.5)  # geç olay satırı okumuş ya da kilitte bekliyor olsun
    finally:
        await redis.aclose()
        await engine.dispose()

    assert await late == ["stale"]
    assert (await _state(tenant_id))[:2] == (PlanTier.FREE, SubscriptionStatus.CANCELED)


async def test_biten_abonelikten_sonra_yeni_satin_alma_odemeden_acilmaz(client: TestClient) -> None:
    tenant_id, _, _ = _register(client)
    await _apply(_event(tenant_id, "subscription.activated"))
    await _apply(_event(tenant_id, "subscription.expired", at=NOW + timedelta(days=30)))
    assert (await _state(tenant_id))[2] is None
    provider = FakeBillingProvider()

    result = await _in_tenant(
        tenant_id,
        lambda session: billing.request_plan_change(
            session, provider, tenant_id=tenant_id, target_tier=PlanTier.PRO
        ),
    )

    assert result.checkout is not None  # ölü aboneliğe plan değişikliği değil, yeni ödeme
    assert provider.calls_for("change_plan") == []
    assert (await _state(tenant_id))[0] is PlanTier.FREE


async def test_eski_aboneligin_gec_olayi_yenisini_kapatmaz(client: TestClient) -> None:
    tenant_id, _, _ = _register(client)
    await _apply(_event(tenant_id, "subscription.activated", reference="yeni"))

    outcome = await _apply(
        _event(tenant_id, "subscription.expired", reference="eski", at=NOW + timedelta(hours=1))
    )

    assert outcome == ["stale"]
    assert (await _state(tenant_id))[:3] == (PlanTier.PRO, SubscriptionStatus.ACTIVE, "yeni")


async def test_odenmemis_abonelik_plan_acmaz(client: TestClient) -> None:
    tenant_id, _, _ = _register(client)

    await _apply(_event(tenant_id, "x.unknown", status=SubscriptionStatus.PAST_DUE))

    assert (await _state(tenant_id))[0] is PlanTier.FREE


async def test_mutabakat_plani_dusurmez(client: TestClient) -> None:
    """Sağlayıcıda düşük plan görünmesi kapatma yönüdür: raporlanır, uygulanmaz."""
    tenant_id, _, _ = _register(client)
    await _apply(_event(tenant_id, "subscription.activated", plan=PlanTier.ENTERPRISE))
    provider = FakeBillingProvider(
        remote_state={
            "sub-1": ProviderSubscriptionState(
                status=SubscriptionStatus.ACTIVE, plan_tier=PlanTier.PRO
            )
        }
    )

    report = await _in_tenant(
        tenant_id,
        lambda session: billing.reconcile_subscriptions(session, provider, tenant_ids=[tenant_id]),
    )

    assert (report.repaired, report.needs_review) == (0, 1)
    assert (await _state(tenant_id))[0] is PlanTier.ENTERPRISE


# ── Hesap kapatma ────────────────────────────────────────────────────────────


@pytest.mark.parametrize("provider_fails", [False, True])
def test_hesap_kapatma_tahsilati_durdurur(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, provider_fails: bool
) -> None:
    tenant_id, _, slug = _register(client)
    asyncio.run(_apply(_event(tenant_id, "subscription.activated")))
    provider = FakeBillingProvider()
    if provider_fails:

        async def refuse(**_: object) -> None:
            raise BillingError("ulaşılamadı")

        monkeypatch.setattr(provider, "cancel_subscription", refuse)
    monkeypatch.setattr(
        "tenderiq_api.routers.v1.organizations.create_billing_provider",
        lambda *_args, **_kwargs: provider,
    )
    token = client.post(
        "/api/v1/auth/login", json={"email": f"{slug}@org.com", "password": "sifre-12345"}
    ).json()["access_token"]

    response = client.post(
        "/api/v1/organizations/current/close",
        json={"confirm_slug": slug},
        headers={"Authorization": f"Bearer {token}"},
    )

    engine = create_sync_engine(os.environ["DATABASE_URL"])
    with Session(engine) as session:
        still_open = session.scalar(select(Organization.id).where(Organization.id == tenant_id))
    engine.dispose()
    if provider_fails:
        assert response.status_code == 503, response.text
        assert still_open is not None
    else:
        assert response.status_code == 200, response.text
        assert still_open is None
        assert len(provider.calls_for("cancel_subscription")) == 1


# ── Bildirimler ──────────────────────────────────────────────────────────────


@pytest.fixture
def outbox(monkeypatch: pytest.MonkeyPatch) -> list[EmailMessage]:
    provider = MemoryEmailProvider()
    for module in (budget_notifications, storage_notifications):
        monkeypatch.setattr(module, "create_email_provider", lambda _settings: provider)
    return provider.sent


def _add_admin(tenant_id: uuid.UUID, user_id: uuid.UUID) -> None:
    engine = create_sync_engine(os.environ["DATABASE_URL"])
    with Session(engine) as session, session.begin():
        session.add(Membership(user_id=user_id, organization_id=tenant_id, role=Role.ADMIN))
    engine.dispose()


async def test_kota_uyarisi_donem_basina_yonetici_basina_bir_kez_gider(
    client: TestClient, outbox: list[EmailMessage]
) -> None:
    tenant_id, _, _ = _register(client)
    _, second_admin, _ = _register(client)
    _add_admin(tenant_id, second_admin)

    async def notify(session: AsyncSession) -> int:
        redis = Redis.from_url(get_settings().redis_url)
        try:
            return await storage_notifications.notify_storage_threshold(
                session,
                tenant_id=tenant_id,
                used_bytes=90,
                limit_bytes=100,
                exceeded=False,
                redis=redis,
            )
        finally:
            await redis.aclose()

    assert [await _in_tenant(tenant_id, notify) for _ in range(3)] == [2, 0, 0]
    assert len(outbox) == 2


def test_butce_uyarisi_donem_basina_yonetici_basina_bir_kez_gider(
    client: TestClient, outbox: list[EmailMessage]
) -> None:
    tenant_id, _, _ = _register(client)
    worker_db._engine = None
    worker_db._factory = None
    counts = []
    for _ in range(3):
        with worker_db.tenant_session(tenant_id) as session:
            counts.append(
                budget_notifications.notify_budget_threshold(
                    session,
                    tenant_id=tenant_id,
                    spent_micros=20_000_000,
                    limit_micros=25_000_000,
                    period_end=NOW,
                    period_key="2026-12",
                    exceeded=False,
                )
            )

    assert counts == [1, 0, 0]
    assert len(outbox) == 1
