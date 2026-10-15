from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import SQLAlchemyError

from daftar_api import __version__
from daftar_api.api import router
from daftar_api.codex_runtime import recover_interrupted_runtime
from daftar_api.config import get_settings
from daftar_api.errors import RequestIdMiddleware, register_error_handlers
from daftar_api.runtime_api import router as runtime_router
from daftar_api.schemas import ErrorEnvelope

logger = logging.getLogger(__name__)


def _recover_interrupted_runtime_safely() -> None:
    try:
        recover_interrupted_runtime()
    except SQLAlchemyError:
        logger.exception("Runtime recovery deferred because the database is unavailable")


def create_app() -> FastAPI:
    settings = get_settings()
    logging.basicConfig(level=settings.log_level.upper())
    app = FastAPI(
        title="Daftar API",
        summary="Backend foundation and versioned contracts for Daftar",
        version=__version__,
        docs_url="/api/docs",
        redoc_url="/api/redoc",
        openapi_url="/api/openapi.json",
        responses={422: {"model": ErrorEnvelope}},
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Content-Type",
            "Idempotency-Key",
            "Last-Event-ID",
            "X-Daftar-CSRF",
            "X-Request-ID",
        ],
    )
    app.add_middleware(RequestIdMiddleware)
    register_error_handlers(app)
    app.include_router(router)
    app.include_router(runtime_router)
    app.router.add_event_handler("startup", _recover_interrupted_runtime_safely)
    return app


app = create_app()
