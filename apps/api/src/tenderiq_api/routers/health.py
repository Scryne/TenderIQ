"""Sağlık uçları: /healthz (liveness) ve /readyz (readiness)."""

from __future__ import annotations

from fastapi import APIRouter, Request, Response, status
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tenderiq_api.schemas import HealthResponse, ReadinessComponent, ReadinessResponse
from tenderiq_core.logging import get_logger

logger = get_logger("tenderiq.api.health")

router = APIRouter(tags=["health"])


@router.get("/healthz", response_model=HealthResponse)
async def healthz() -> HealthResponse:
    """Liveness — süreç ayakta mı (bağımlılık kontrol etmez)."""
    return HealthResponse(status="ok")


def _unhealthy(name: str, exc: Exception) -> ReadinessComponent:
    """Ayrıntı loga gider; kimliksiz uç yalnız hata türünü söyler (sunucu adresi sızmaz)."""
    logger.error("hazirlik_denetimi_basarisiz", component=name, error=str(exc))
    return ReadinessComponent(name=name, healthy=False, detail=type(exc).__name__)


async def _check_database(engine: AsyncEngine) -> ReadinessComponent:
    """Uygulamanın havuzlu engine'i üzerinden DB erişimini yoklar."""
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return ReadinessComponent(name="database", healthy=True)
    except Exception as exc:
        return _unhealthy("database", exc)


async def _check_redis(client: Redis) -> ReadinessComponent:
    """Uygulamanın PAYLAŞILAN Redis istemcisini yoklar.

    Her yoklamada yeni istemci kurmak, probe sıklığında gereksiz bağlantı üretir
    ve asıl önemlisi uygulamanın gerçekten kullandığı havuzu ölçmez. İstemci
    lifespan'e ait olduğu için burada KAPATILMAZ.
    """
    try:
        await client.ping()
        return ReadinessComponent(name="redis", healthy=True)
    except Exception as exc:
        return _unhealthy("redis", exc)


@router.get("/readyz", response_model=ReadinessResponse)
async def readyz(request: Request, response: Response) -> ReadinessResponse:
    """Readiness — DB ve Redis erişilebilir mi; değilse 503 döner."""
    engine: AsyncEngine = request.app.state.engine
    redis: Redis = request.app.state.redis
    components = [await _check_database(engine), await _check_redis(redis)]
    ready = all(component.healthy for component in components)
    if not ready:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return ReadinessResponse(ready=ready, components=components)
