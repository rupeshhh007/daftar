"""Same-origin team app; API and protected runtime routes keep their existing guards."""

from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI
from starlette.exceptions import HTTPException
from starlette.responses import Response
from starlette.staticfiles import StaticFiles
from starlette.types import Scope

from daftar_api.main import create_hosted_app


class TeamStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope: Scope) -> Response:
        try:
            response = await super().get_response(path, scope)
        except HTTPException as error:
            # Only client navigation falls back. Missing scripts and unknown API
            # routes must remain errors, never a successful-looking HTML response.
            if (
                error.status_code != 404
                or scope["method"] not in {"GET", "HEAD"}
                or path.startswith("api/")
                or "." in Path(path).name
            ):
                raise
            response = await super().get_response("index.html", scope)
        response.headers["Cache-Control"] = (
            "public, max-age=31536000, immutable" if path.startswith("assets/") else "no-store"
        )
        return response


def create_hosted_web_app(directory: Path | None = None) -> FastAPI:
    root = directory or Path(os.environ.get("DAFTAR_WEB_DIST", "apps/web/dist"))
    if not (root / "index.html").is_file():
        raise RuntimeError("Build the team frontend before starting the hosted web app")
    app = create_hosted_app()
    app.mount("/", TeamStaticFiles(directory=root, html=True))
    return app
