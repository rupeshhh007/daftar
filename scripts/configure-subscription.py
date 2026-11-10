"""Operator-run native subscription sign-in; no passwords/tokens pass through Daftar chat."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import tempfile
import uuid
from pathlib import Path
from typing import Literal

from daftar_api.config import Settings
from daftar_api.db import SessionLocal
from daftar_api.errors import ApiError
from daftar_api.provider_accounts import register_native_account
from daftar_worker.provider import ProviderError
from daftar_worker.subscription_cli import SubscriptionCLIProvider, profile_lock
from dotenv import load_dotenv
from pydantic import BaseModel
from sqlalchemy.exc import SQLAlchemyError


class ConnectionCheck(BaseModel):
    status: Literal["ok"]


def activate(path: Path, settings: Settings) -> None:
    values = {
        "DAFTAR_PLANNING_PROVIDER": settings.planning_provider,
        "DAFTAR_PLANNING_ACCOUNT_ID": str(settings.planning_account_id),
        "DAFTAR_PLANNING_WORKSPACE_ID": str(settings.planning_workspace_id),
        "DAFTAR_PLANNING_MODEL": settings.planning_model or "",
    }
    if path.name != ".env.team.local":
        raise ValueError("Use ignored .env.team.local")
    lines = path.read_text().splitlines()
    lines = [line for line in lines if line.partition("=")[0] not in values]
    # JSON quoting prevents model values from becoming dotenv interpolation or new lines.
    lines.extend(f"{key}={json.dumps(value)}" for key, value in values.items())
    temporary: str | None = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as output:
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


def main() -> int:
    parser = argparse.ArgumentParser(description="Connect an isolated native subscription account")
    parser.add_argument("provider", choices=["gemini", "claude"])
    parser.add_argument("--workspace-id", required=True, type=uuid.UUID)
    parser.add_argument("--model", required=True)
    parser.add_argument("--account-id", type=uuid.UUID, default=None)
    parser.add_argument(
        "--activate",
        action="store_true",
        help="After verification, replace workspace provider defaults",
    )
    args = parser.parse_args()
    if args.provider == "gemini":
        print("Consumer Google sign-in for Gemini CLI is retired. Google integration is deferred.")
        print("Existing provider configuration and account credentials are unchanged.")
        return 1
    binary = shutil.which(args.provider)
    if binary is None:
        print(f"Install the official {args.provider} CLI first; nothing was changed.")
        return 1
    path = Path(__file__).resolve().parents[1] / ".env.team.local"
    load_dotenv(path, override=True)
    account_id = args.account_id or uuid.uuid4()
    provider = "claude_subscription"
    try:
        settings = Settings(
            _env_file=None,
            planning_provider=provider,
            planning_account_id=account_id,
            planning_workspace_id=args.workspace_id,
            planning_model=args.model,
        )
        root = settings.runtime_data_dir / "subscription-profiles"
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        root.chmod(0o700)
        parent = root / provider
        parent.mkdir(mode=0o700, exist_ok=True)
        profile = parent / str(account_id)
        if profile.resolve() != root.resolve() / provider / str(account_id):
            raise ValueError("Unsafe profile path")
        profile.mkdir(mode=0o700, exist_ok=True)
        profile.chmod(0o700)
        environment = {
            key: os.environ[key] for key in ("PATH", "HOME", "TMPDIR", "USER") if key in os.environ
        }
        environment["CLAUDE_CONFIG_DIR"] = str(profile)
        command = [binary, "auth", "login"]
        print(
            "Complete subscription sign-in in the official Claude CLI; "
            "do not choose Console/API billing."
        )
        with profile_lock(profile, lambda: False, 10):
            result = subprocess.run(command, cwd=profile, env=environment, check=False)
        if result.returncode:
            print("Sign-in did not complete. Existing workspace defaults are unchanged.")
            return 1
        print("Verifying with one small subscription request; no repository source is sent.")
        client = SubscriptionCLIProvider(
            settings, provider=provider, account_id=account_id, model=args.model
        )
        client._generate('Return {"status":"ok"}. This is a connection check.', ConnectionCheck)
        with SessionLocal() as db, db.begin():
            register_native_account(db, args.workspace_id, account_id, provider, args.model)
        if args.activate:
            activate(path, settings)
            print(
                "Verified and saved to ignored .env.team.local. "
                "Restart the API and source/planning workers."
            )
        else:
            print("Subscription request verified. Existing workspace defaults are unchanged.")
        print(f"Account ID: {account_id}")
        return 0
    except (ProviderError, ApiError, SQLAlchemyError, OSError, ValueError):
        print(
            "Setup was not activated. Check native sign-in, the model and subscription allowance."
        )
        return 1
    except KeyboardInterrupt:
        print("\nSetup cancelled. Workspace defaults are unchanged.")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
