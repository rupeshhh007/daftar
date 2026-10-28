"""Configure a workspace operator's Vercel credential without echoing it."""

from __future__ import annotations

import argparse
import getpass
import os
import re
import tempfile
from pathlib import Path

import httpx
from daftar_api.config import Settings
from daftar_api.errors import ApiError
from daftar_worker.execution_provider import VercelExecutor


def configure(path: Path, token: str, team: str, project: str) -> None:
    if path.name != ".env.team.local" or not path.is_file():
        raise ValueError("Configure the existing team server first")
    if not re.fullmatch(r"team_[A-Za-z0-9]+", team) or not re.fullmatch(
        r"prj_[A-Za-z0-9]+", project
    ):
        raise ValueError("Use Vercel team and project IDs")
    if len(token.strip()) < 10 or any(char in token for char in "\r\n\"' "):
        raise ValueError("Enter a valid single-line server token")
    Settings(
        _env_file=path,
        team_execution_enabled=True,
        execution_vercel_token=token.strip(),
        execution_vercel_team_id=team,
        execution_vercel_project_id=project,
    )
    VercelExecutor(token.strip(), team, project).assert_free_account()
    values = {
        "DAFTAR_EXECUTION_VERCEL_TOKEN": token.strip(),
        "DAFTAR_EXECUTION_VERCEL_TEAM_ID": team,
        "DAFTAR_EXECUTION_VERCEL_PROJECT_ID": project,
        "DAFTAR_TEAM_EXECUTION_ENABLED": "true",
    }
    lines = [line for line in path.read_text().splitlines() if line.partition("=")[0] not in values]
    lines.extend(f"{name}={value}" for name, value in values.items())
    temporary: str | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", dir=path.parent, prefix=".env.team.local.", delete=False
        ) as output:
            temporary = output.name
            os.fchmod(output.fileno(), 0o600)
            output.write("\n".join(lines) + "\n")
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, path)
        temporary = None
    finally:
        if temporary:
            Path(temporary).unlink(missing_ok=True)


def diagnose(
    token: str, team: str, project: str, *, transport: httpx.BaseTransport | None = None
) -> None:
    """Read only scoped access and billing metadata; never persist or echo the token."""
    if not re.fullmatch(r"team_[A-Za-z0-9]+", team) or not re.fullmatch(
        r"prj_[A-Za-z0-9]+", project
    ):
        raise ValueError("Use Vercel team and project IDs")
    headers = {"Authorization": "Bearer " + token.strip()}
    with httpx.Client(timeout=20, follow_redirects=False, transport=transport) as client:
        for name, path, query in (
            ("Team with scope", "/v2/teams/" + team, {"teamId": team}),
            ("Team inferred scope", "/v2/teams/" + team, {}),
            ("Project with scope", "/v9/projects/" + project, {"teamId": team}),
            ("Project inferred scope", "/v9/projects/" + project, {}),
            ("Account", "/v2/user", {}),
        ):
            response = client.get("https://api.vercel.com" + path, params=query, headers=headers)
            try:
                data = response.json() if response.is_success else {}
                billing = data.get("billing") or {}
                plan = billing.get("plan") if isinstance(billing, dict) else None
                verified_plan = plan if plan in {"hobby", "pro", "enterprise"} else "unavailable"
                project_matches = data.get("id") == project and data.get("accountId") == team
            except (ValueError, AttributeError):
                verified_plan, project_matches = "unavailable", False
            detail = f", plan: {verified_plan}" if name.startswith("Team") else ""
            if name.startswith("Project") and response.is_success:
                detail = f", selected project and team match: {project_matches}"
            print(f"{name}: HTTP {response.status_code}{detail}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Configure Daftar's free-tier execution worker")
    parser.add_argument("--team-id", required=True)
    parser.add_argument("--project-id", required=True)
    parser.add_argument("--diagnose", action="store_true", help="Check access without saving")
    args = parser.parse_args()
    try:
        token = getpass.getpass("Vercel server token (hidden): ")
        if args.diagnose:
            diagnose(token, args.team_id, args.project_id)
            print("No token was saved.")
            return 0
        configure(
            Path(__file__).resolve().parents[1] / ".env.team.local",
            token,
            args.team_id,
            args.project_id,
        )
    except ApiError as error:
        print("Setup was not saved: " + error.message)
        return 1
    except (ValueError, OSError, httpx.HTTPError):
        print("Setup was not saved. Check the token, Hobby team and project IDs.")
        return 1
    except (EOFError, KeyboardInterrupt):
        print("\nSetup cancelled.")
        return 1
    print(
        "Saved to ignored .env.team.local with owner-only permissions. "
        "Restart the team API and verification worker."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
