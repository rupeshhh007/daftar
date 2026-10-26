"""Local operator setup: prompt for GitHub App credentials without echoing or committing them."""

from __future__ import annotations

import getpass
import os
import tempfile
from pathlib import Path

from cryptography.fernet import Fernet
from daftar_api.config import Settings


def configure(path: Path, app_id: str, slug: str, client_id: str, client_secret: str) -> None:
    if path.name != ".env.team.local":
        raise ValueError("Use the ignored .env.team.local file")
    if any(
        not value.strip() or "\n" in value or "\r" in value
        for value in (app_id, slug, client_id, client_secret)
    ):
        raise ValueError("All fields must be nonempty single-line values")
    lines = path.read_text().splitlines() if path.exists() else []
    current = dict(
        line.split("=", 1) for line in lines if line.startswith("DAFTAR_GITHUB_") and "=" in line
    )
    key = (
        current.get("DAFTAR_GITHUB_TOKEN_KEY", "").strip().strip("\"'")
        or Fernet.generate_key().decode()
    )
    values = {
        "DAFTAR_GITHUB_APP_ID": app_id.strip(),
        "DAFTAR_GITHUB_APP_SLUG": slug.strip(),
        "DAFTAR_GITHUB_CLIENT_ID": client_id.strip(),
        "DAFTAR_GITHUB_CLIENT_SECRET": client_secret.strip(),
        "DAFTAR_GITHUB_TOKEN_KEY": key,
    }
    # Validate everything before touching the existing file. Never display ValidationError input.
    Settings(
        _env_file=path if path.exists() else None,
        github_app_id=int(values["DAFTAR_GITHUB_APP_ID"]),
        github_app_slug=values["DAFTAR_GITHUB_APP_SLUG"],
        github_client_id=values["DAFTAR_GITHUB_CLIENT_ID"],
        github_client_secret=values["DAFTAR_GITHUB_CLIENT_SECRET"],
        github_token_key=key,
    )
    updated = [line for line in lines if line.partition("=")[0] not in values]
    updated.extend(f"{name}={value}" for name, value in values.items())
    temporary: str | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", dir=path.parent, prefix=".env.team.local.", delete=False
        ) as output:
            temporary = output.name
            os.fchmod(output.fileno(), 0o600)
            output.write("\n".join(updated) + "\n")
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, path)
        temporary = None
    finally:
        if temporary:
            Path(temporary).unlink(missing_ok=True)


def main() -> int:
    target = Path(__file__).resolve().parents[1] / ".env.team.local"
    print("GitHub repository App setup (separate from the Supabase sign-in OAuth app).")
    try:
        configure(
            target,
            input("App ID: "),
            input("App slug: "),
            input("Client ID: "),
            getpass.getpass("Client secret (hidden): "),
        )
    except (ValueError, OSError):
        print("Setup could not be saved. Check the App fields and existing server configuration.")
        return 1
    except (EOFError, KeyboardInterrupt):
        print("\nSetup cancelled.")
        return 1
    print("Saved to ignored .env.team.local with owner-only permissions. Restart the team API.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
