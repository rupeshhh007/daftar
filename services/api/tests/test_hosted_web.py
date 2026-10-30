from pathlib import Path
from typing import Any

from daftar_api.hosted import create_hosted_web_app
from fastapi.testclient import TestClient
from test_team import team_clients as team_clients


def test_hosted_spa_never_masks_api_or_missing_asset_errors(
    team_clients: tuple[Any, ...],
    tmp_path: Path,
) -> None:
    del team_clients
    (tmp_path / "index.html").write_text("<!doctype html><title>Explicit team app fixture</title>")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "fixture.js").write_text("export const fixture = true;")
    with TestClient(create_hosted_web_app(tmp_path)) as client:
        page = client.get("/app/projects/fixture/office")
        assert page.status_code == 200 and "Explicit team app fixture" in page.text
        assert page.headers["cache-control"] == "no-store"
        assert client.get("/assets/fixture.js").headers["cache-control"].endswith("immutable")
        assert client.get("/assets/missing.js").status_code == 404
        assert client.get("/api/v1/missing").status_code == 404
        assert client.get("/api/v1/health").json()["status"] == "ok"
        assert client.get("/api/v1/runtime/capabilities").status_code == 403
