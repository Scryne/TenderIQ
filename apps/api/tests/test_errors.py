"""Tutarlı hata modeli testleri (§9.1)."""

from __future__ import annotations

from fastapi.testclient import TestClient


def test_unknown_route_returns_structured_error(client: TestClient) -> None:
    response = client.get("/api/v1/bilinmeyen-uc")
    assert response.status_code == 404
    body = response.json()
    assert body["error"]["code"] == "not_found"
    assert isinstance(body["error"]["message"], str)


def test_istek_kimligi_yalniz_guvenli_bicimdeyse_tasinir(client: TestClient) -> None:
    """Kimlik loglara yazılır: denetimsiz değer günlük satırı uydurmaya yarardı."""
    kept = client.get("/healthz", headers={"X-Request-ID": "istek-1.a_B"})
    replaced = client.get("/healthz", headers={"X-Request-ID": "a b\tlevel=error"})
    oversized = client.get("/healthz", headers={"X-Request-ID": "a" * 500})

    assert kept.headers["X-Request-ID"] == "istek-1.a_B"
    assert len(replaced.headers["X-Request-ID"]) == 32
    assert len(oversized.headers["X-Request-ID"]) == 32


def test_405_yaniti_allow_basligini_korur(client: TestClient) -> None:
    response = client.post("/healthz")

    assert response.status_code == 405
    assert response.headers["allow"] == "GET"
