from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import SQLAlchemyError

from daftar_api import __version__
from daftar_api.api import router
from daftar_api.assistant_api import router as assistant_router
from daftar_api.autopilot_api import router as autopilot_router
from daftar_api.codex_runtime import recover_interrupted_runtime
from daftar_api.config import get_settings
from daftar_api.errors import RedactAuthCallbackQuery, RequestIdMiddleware, register_error_handlers
from daftar_api.github_api import router as github_router
from daftar_api.project_team import router as project_team_router
from daftar_api.provider_api import router as provider_router
from daftar_api.provider_pairing import PairingBodyLimit
from daftar_api.provider_pairing import router as provider_pairing_router
from daftar_api.publication_api import router as publication_router
from daftar_api.runtime_api import router as runtime_router
from daftar_api.schemas import ErrorEnvelope
from daftar_api.task_collaboration import router as task_collaboration_router
from daftar_api.team_api import router as team_router
from daftar_api.team_build_api import router as team_build_router
from daftar_api.verification_api import router as verification_router
from daftar_api.workspace_chat import router as workspace_chat_router

logger = logging.getLogger(__name__)


def _recover_interrupted_runtime_safely() -> None:
    try:
        recover_interrupted_runtime()
    except SQLAlchemyError:
        logger.exception("Runtime recovery deferred because the database is unavailable")


def create_app() -> FastAPI:
    settings = get_settings()
    logging.basicConfig(level=settings.log_level.upper())
    access_logger = logging.getLogger("uvicorn.access")
    if not any(isinstance(item, RedactAuthCallbackQuery) for item in access_logger.filters):
        access_logger.addFilter(RedactAuthCallbackQuery())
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
        expose_headers=["Retry-After"],
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Content-Type",
            "Idempotency-Key",
            "Last-Event-ID",
            "X-Daftar-CSRF",
            "X-Request-ID",
            "X-Daftar-Workspace",
        ],
    )
    app.add_middleware(PairingBodyLimit)
    app.add_middleware(RequestIdMiddleware)
    register_error_handlers(app)
    app.include_router(router)
    app.include_router(runtime_router)
    app.include_router(team_router)
    app.include_router(github_router)
    app.include_router(team_build_router)
    app.include_router(provider_router)
    app.include_router(project_team_router)
    app.include_router(provider_pairing_router)
    app.include_router(workspace_chat_router)
    app.include_router(assistant_router)
    app.include_router(task_collaboration_router)
    app.include_router(autopilot_router)
    app.include_router(publication_router)
    app.include_router(verification_router)
    if settings.deployment_mode == "local":
        app.router.add_event_handler("startup", _recover_interrupted_runtime_safely)
    return app


def create_hosted_app() -> FastAPI:
    if get_settings().deployment_mode != "hosted":
        raise RuntimeError("Hosted entry point requires DAFTAR_DEPLOYMENT_MODE=hosted")
    return create_app()


app = create_app()
