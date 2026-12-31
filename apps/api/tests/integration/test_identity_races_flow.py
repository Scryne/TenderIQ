"""Kimlik, davet ve üyelikte tek kullanım, eşzamanlılık ve hesap devralma denetimleri.

İstekler gerçekten paralel gönderilir (iş parçacığı + bariyer): sırayla koşan bir
test, kilitsiz "oku, karar ver, yaz" yollarını her zaman doğru gösterirdi.
"""

from __future__ import annotations

import asyncio
import re
import uuid
from collections.abc import Awaitable, Callable
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import httpx
import pytest
from fastapi.testclient import TestClient
from redis.asyncio import Redis as AsyncRedis
from sqlalchemy import create_engine, select, update
from sqlalchemy.orm import Session

from tenderiq_core.config import get_settings
from tenderiq_core.email import MemoryEmailProvider
from tenderiq_core.models import Membership, Role, User
from tenderiq_core.services import one_time_tokens, refresh_tokens

pytestmark = pytest.mark.integration

_INVITE = re.compile(r"accept-invitation\?token=([A-Za-z0-9_-]+)")
PASSWORD = "sifre-12345"


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _slug(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:6]}"


def _register(client: TestClient, slug: str) -> tuple[str, str]:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "org_name": slug,
            "org_slug": slug,
            "email": f"{slug}@org.com",
            "password": PASSWORD,
        },
    )
    assert response.status_code == 201, response.text
    user = response.json()["user"]
    return user["tenant_id"], user["id"]


def _login(client: TestClient, slug: str, password: str = PASSWORD) -> httpx.Response:
    return client.post(
        "/api/v1/auth/login", json={"email": f"{slug}@org.com", "password": password}
    )


def _parallel(*calls: Callable[[], httpx.Response]) -> list[httpx.Response]:
    barrier = Barrier(len(calls))

    def run(call: Callable[[], httpx.Response]) -> httpx.Response:
        barrier.wait(timeout=10)
        return call()

    with ThreadPoolExecutor(len(calls)) as pool:
        return list(pool.map(run, calls))


def _invite(client: TestClient, admin_token: str, email: str) -> str:
    provider = MemoryEmailProvider()
    client.app.state.email_provider = provider  # type: ignore[attr-defined]
    response = client.post(
        "/api/v1/invitations",
        json={"email": email, "role": "member"},
        headers=_auth(admin_token),
    )
    assert response.status_code == 201, response.text
    match = _INVITE.search(provider.sent[-1].text)
    assert match is not None
    return match.group(1)


# ── Davet ────────────────────────────────────────────────────────────────────


def test_davet_eszamanli_iki_kabulde_bir_kez_harcanir(
    api_client: TestClient, app_database_url: str
) -> None:
    slug = _slug("yaris")
    org, _ = _register(api_client, slug)
    email = f"{_slug('davetli')}@org.com"
    token = _invite(api_client, _login(api_client, slug).json()["access_token"], email)

    def accept() -> httpx.Response:
        return api_client.post(
            "/api/v1/invitations/accept", json={"token": token, "password": "yeni-sifre-1"}
        )

    statuses = sorted(r.status_code for r in _parallel(*[accept] * 4))

    assert statuses == [200, 400, 400, 400]
    engine = create_engine(app_database_url)
    with Session(engine) as session:
        members = session.scalars(
            select(Membership)
            .join(User, User.id == Membership.user_id)
            .where(Membership.organization_id == uuid.UUID(org), User.email == email)
        ).all()
    engine.dispose()
    assert len(members) == 1


def test_onceden_acilmis_dogrulanmamis_hesap_daveti_ele_geciremez(api_client: TestClient) -> None:
    """Davetlinin adresiyle hesabı önce BAŞKASI açtıysa parolası geçersizleşir."""
    admin_slug, victim_slug = _slug("kurum"), _slug("kurban")
    org, _ = _register(api_client, admin_slug)
    _register(api_client, victim_slug)  # saldırgan, kurbanın adresiyle
    attacker = _login(api_client, victim_slug).json()
    token = _invite(
        api_client, _login(api_client, admin_slug).json()["access_token"], f"{victim_slug}@org.com"
    )

    preview = api_client.get(f"/api/v1/invitations/lookup?token={token}").json()
    assert preview["account_exists"] is False  # arayüz parola sorar
    without_password = api_client.post("/api/v1/invitations/accept", json={"token": token})
    assert without_password.status_code == 400

    accepted = api_client.post(
        "/api/v1/invitations/accept", json={"token": token, "password": "kurbanin-sifresi"}
    )
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["tokens"] is not None

    assert _login(api_client, victim_slug).status_code == 401
    refreshed = api_client.post(
        "/api/v1/auth/refresh", json={"refresh_token": attacker["refresh_token"]}
    )
    assert refreshed.status_code == 401
    me = api_client.get(
        "/api/v1/auth/me", headers=_auth(accepted.json()["tokens"]["access_token"])
    ).json()
    assert me["tenant_id"] == org
    assert me["email_verified"] is True


def test_kapatilmis_organizasyonun_daveti_gecersizdir(api_client: TestClient) -> None:
    slug = _slug("kapali")
    _register(api_client, slug)
    admin = _login(api_client, slug).json()["access_token"]
    token = _invite(api_client, admin, f"{_slug('gec')}@org.com")
    closed = api_client.post(
        "/api/v1/organizations/current/close", json={"confirm_slug": slug}, headers=_auth(admin)
    )
    assert closed.status_code == 200, closed.text

    assert api_client.get(f"/api/v1/invitations/lookup?token={token}").status_code == 400
    accepted = api_client.post(
        "/api/v1/invitations/accept", json={"token": token, "password": "yeni-sifre-1"}
    )
    assert accepted.status_code == 400


def test_davet_gonderimi_oran_sinirlidir(
    api_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("INVITATION_RATE_LIMIT_PER_HOUR", "2")
    get_settings.cache_clear()
    slug = _slug("spam")
    _register(api_client, slug)
    admin = _login(api_client, slug).json()["access_token"]

    statuses = [
        api_client.post(
            "/api/v1/invitations", json={"email": f"{_slug('x')}@org.com"}, headers=_auth(admin)
        ).status_code
        for _ in range(3)
    ]

    assert statuses == [201, 201, 429]


# ── Son yönetici ─────────────────────────────────────────────────────────────


def test_iki_yonetici_birbirini_ayni_anda_dusuremez(
    api_client: TestClient, app_database_url: str
) -> None:
    """Kilitsiz sayımda ikisi de "bir yönetici daha var" görür, org yöneticisiz kalırdı."""
    engine = create_engine(app_database_url)
    for _ in range(5):
        first, second = _slug("yon1"), _slug("yon2")
        org, first_id = _register(api_client, first)
        _, second_id = _register(api_client, second)
        with Session(engine) as session, session.begin():
            session.add(
                Membership(
                    user_id=uuid.UUID(second_id), organization_id=uuid.UUID(org), role=Role.ADMIN
                )
            )
        first_token = _login(api_client, first).json()["access_token"]
        second_token = api_client.post(
            "/api/v1/auth/switch-org",
            json={"organization_id": org},
            headers=_auth(_login(api_client, second).json()["access_token"]),
        ).json()["access_token"]

        def demote(token: str, target: str) -> Callable[[], httpx.Response]:
            return lambda: api_client.patch(
                f"/api/v1/members/{target}", json={"role": "member"}, headers=_auth(token)
            )

        responses = _parallel(demote(first_token, second_id), demote(second_token, first_id))

        assert sorted(r.status_code for r in responses) == [200, 409]
        with Session(engine) as session:
            admins = session.scalars(
                select(Membership).where(
                    Membership.organization_id == uuid.UUID(org), Membership.role == Role.ADMIN
                )
            ).all()
        assert len(admins) == 1
    engine.dispose()


# ── Parola sıfırlama ve oturum ───────────────────────────────────────────────


def _with_redis(action: Callable[[AsyncRedis], Awaitable[object]]) -> object:
    async def run() -> object:
        client = AsyncRedis.from_url(get_settings().redis_url)
        try:
            return await action(client)
        finally:
            await client.aclose()

    return asyncio.run(run())


def _reset_token(user_id: str) -> str:
    return str(
        _with_redis(
            lambda redis: one_time_tokens.issue(
                redis,
                purpose=one_time_tokens.PASSWORD_RESET,
                user_id=uuid.UUID(user_id),
                ttl_seconds=600,
            )
        )
    )


def test_sifirlama_sonrasi_eski_baglantilar_da_olur(api_client: TestClient) -> None:
    slug = _slug("sifir")
    _, user_id = _register(api_client, slug)
    older, newer = _reset_token(user_id), _reset_token(user_id)

    def reset(token: str, password: str) -> int:
        return api_client.post(
            "/api/v1/auth/reset-password", json={"token": token, "new_password": password}
        ).status_code

    assert reset(newer, "ikinci-sifre-1") == 204
    assert reset(newer, "ucuncu-sifre-1") == 400
    assert reset(older, "ucuncu-sifre-1") == 400
    assert _login(api_client, slug, "ikinci-sifre-1").status_code == 200


def test_sifirlama_baglantisi_eszamanli_kullanimda_bir_kez_gecer(api_client: TestClient) -> None:
    slug = _slug("tek")
    _, user_id = _register(api_client, slug)
    token = _reset_token(user_id)

    responses = _parallel(
        *[
            lambda: api_client.post(
                "/api/v1/auth/reset-password", json={"token": token, "new_password": "yeni-sifre-1"}
            )
        ]
        * 4
    )

    assert sorted(r.status_code for r in responses) == [204, 400, 400, 400]


def test_cikis_ile_yarisan_yenileme_oturumu_diriltmez(app_database_url: str) -> None:
    """İptal, yenilemenin ortasına denk gelse de üretilen token kullanılamaz."""
    identity = refresh_tokens.RefreshIdentity(uuid.uuid4(), uuid.uuid4(), "admin")

    async def scenario(redis: AsyncRedis) -> int:
        survivors = 0
        for _ in range(60):
            token = await refresh_tokens.issue_refresh_token(
                redis, identity=identity, ttl_seconds=60
            )
            rotated, _ = await asyncio.gather(
                refresh_tokens.rotate_refresh_token(redis, token, ttl_seconds=60),
                refresh_tokens.revoke_all_for_user(redis, identity.user_id),
                return_exceptions=True,
            )
            if isinstance(rotated, refresh_tokens.RotatedRefresh):
                try:
                    await refresh_tokens.rotate_refresh_token(redis, rotated.token, ttl_seconds=60)
                except refresh_tokens.InvalidRefreshTokenError:
                    continue
                survivors += 1
        return survivors

    assert _with_redis(scenario) == 0


def test_dogrulama_epostasi_yeniden_gonderimi_oran_sinirlidir(api_client: TestClient) -> None:
    slug = _slug("tekrar")
    _register(api_client, slug)
    token = _login(api_client, slug).json()["access_token"]
    limit = get_settings().auth_rate_limit_attempts

    statuses = [
        api_client.post("/api/v1/auth/resend-verification", headers=_auth(token)).status_code
        for _ in range(limit + 1)
    ]

    assert statuses == [204] * limit + [429]


# ── Hesap kapatma ────────────────────────────────────────────────────────────


def test_hesap_kapatma_baska_organizasyondaki_oturumu_dusurmez(
    api_client: TestClient, app_database_url: str
) -> None:
    closing, other = _slug("kapanan"), _slug("diger")
    org, _ = _register(api_client, closing)
    _, member_id = _register(api_client, other)
    engine = create_engine(app_database_url)
    with Session(engine) as session, session.begin():
        session.add(
            Membership(
                user_id=uuid.UUID(member_id), organization_id=uuid.UUID(org), role=Role.MEMBER
            )
        )
        session.execute(
            update(User).where(User.id == uuid.UUID(member_id)).values(email_verified=True)
        )
    engine.dispose()
    own_session = _login(api_client, other).json()["refresh_token"]
    admin = _login(api_client, closing).json()["access_token"]

    closed = api_client.post(
        "/api/v1/organizations/current/close", json={"confirm_slug": closing}, headers=_auth(admin)
    )

    assert closed.status_code == 200, closed.text
    refreshed = api_client.post("/api/v1/auth/refresh", json={"refresh_token": own_session})
    assert refreshed.status_code == 200, refreshed.text


# ── Hata gövdesi ─────────────────────────────────────────────────────────────


def test_dogrulama_hatasi_parolayi_yansitmaz(api_client: TestClient) -> None:
    response = api_client.post(
        "/api/v1/auth/reset-password", json={"token": "t", "new_password": "gizli7x"}
    )

    assert response.status_code == 422
    assert "gizli7x" not in response.text
    assert response.json()["error"]["details"][0]["loc"] == ["body", "new_password"]
