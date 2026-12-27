from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api import imports as _imports_routes  # noqa: F401
from app.api import plots as _plots_routes  # noqa: F401
from app.api.auth import router as auth_router
from app.api.deps import admin_router
from app.api.health import router as health_router
from app.config import Settings, get_settings
from app.db import create_pool
from app.errors import register_error_handlers
from app.logging_config import configure_logging
from app.middleware import NoStoreCacheMiddleware, RequestIDMiddleware
from app.services.ratelimit import SlidingWindowRateLimiter


def create_app(settings: Settings | None = None, *, init_db_pool: bool = True) -> FastAPI:
    cfg = settings or get_settings()
    configure_logging(cfg.LOG_LEVEL)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if init_db_pool:
            pool = create_pool(cfg.DATABASE_URL)
            pool.open(wait=False)
            app.state.db_pool = pool
            try:
                yield
            finally:
                pool.close()
        else:
            yield

    is_prod = cfg.ENV == "prod"
    app = FastAPI(
        title="Mirpur DOHS GIS API",
        docs_url=None if is_prod else "/docs",
        redoc_url=None if is_prod else "/redoc",
        openapi_url=None if is_prod else "/openapi.json",
        lifespan=lifespan,
    )
    app.state.settings = cfg
    app.state.login_rate_limiter = SlidingWindowRateLimiter(max_attempts=5, window_seconds=15 * 60)

    app.add_middleware(NoStoreCacheMiddleware)
    app.add_middleware(RequestIDMiddleware)
    register_error_handlers(app)
    app.include_router(health_router)
    app.include_router(auth_router)
    app.include_router(admin_router)

    return app


app = create_app()
