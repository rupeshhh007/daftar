"""Move a selected ChatGPT registration to an explicitly paired hosted workspace."""

from __future__ import annotations

import argparse
import asyncio
import getpass
import time
import uuid
from pathlib import Path
from urllib.parse import urlsplit

import httpx
from dotenv import load_dotenv


def trusted_origin(value: str) -> str:
    parsed = urlsplit(value)
    local = parsed.hostname in {"localhost", "127.0.0.1"}
    if (
        parsed.username
        or parsed.password
        or parsed.query
        or parsed.fragment
        or parsed.path not in {"", "/"}
        or not parsed.hostname
        or (parsed.scheme != "https" and not (parsed.scheme == "http" and local))
    ):
        raise ValueError("Use the exact HTTPS Daftar origin, without a path or credentials")
    return f"{parsed.scheme}://{parsed.netloc}"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True)
    parser.add_argument("--workspace-id", type=uuid.UUID, required=True)
    parser.add_argument("--account-id", type=uuid.UUID)
    parser.add_argument("--model")
    args = parser.parse_args()
    try:
        origin = trusted_origin(args.url)
    except ValueError as error:
        parser.error(str(error))
    load_dotenv(Path(__file__).resolve().parents[1] / ".env.team.local", override=True)
    from daftar_api.config import get_settings
    from daftar_api.db import SessionLocal
    from daftar_api.models import RuntimeAccount
    from daftar_api.oauth import CredentialRecord, oauth_manager

    settings = get_settings()
    if settings.runtime_credential_backend != "keyring":
        parser.error("Run this on the computer holding the original protected ChatGPT connection")
    account_id = args.account_id or settings.planning_account_id
    model = args.model or settings.planning_model
    if account_id is None or not model:
        parser.error("Select an existing local account and model with --account-id and --model")
    code = getpass.getpass("Daftar pairing code (hidden): ").strip()
    with httpx.Client(base_url=origin, timeout=60, follow_redirects=False) as client:
        inspected = client.post("/api/v1/provider-pairing/inspect", json={"code": code})
        if inspected.status_code != 200:
            raise SystemExit("Pairing is unavailable. Create a fresh code in the hosted workspace.")
        target = inspected.json()
        if target.get("workspace_id") != str(args.workspace_id):
            raise SystemExit("Workspace mismatch. No credentials were read or transferred.")
        print(f"Destination: {origin}")
        print(f"Workspace: {str(target.get('workspace_name', ''))!r} ({args.workspace_id})")
        print("This transfers the selected protected ChatGPT session for workspace agent usage.")
        print(
            "After server confirmation, local access is removed. "
            "The hosted runtime will own refreshes."
        )
        if input("Type CONNECT to continue: ").strip() != "CONNECT":
            print("Cancelled. No credentials were read or transferred.")
            return 0

        async def credentials() -> CredentialRecord | None:
            with SessionLocal() as db, db.begin():
                await oauth_manager.access_token(db, account_id)
            return oauth_manager.store.get(account_id)

        record = asyncio.run(credentials())
        if record is None or record.ext_agent_host_id == target.get("host_id"):
            raise SystemExit("Use a separate local connection; nothing was transferred.")
        payload = {"code": code, "credential": record.model_dump(mode="json"), "model": model}
        result = None
        for attempt in range(3):
            try:
                response = client.post("/api/v1/provider-pairing/import", json=payload)
                if response.status_code == 200:
                    result = response.json()
                    break
                if response.status_code != 503:
                    break
            except httpx.TransportError:
                pass
            if attempt < 2:
                time.sleep(2)
        if not result or result.get("workspace_id") != str(args.workspace_id):
            raise SystemExit(
                "The transfer was not confirmed. Local storage was preserved. "
                "Retry the same code before it expires; do not disconnect the account."
            )
        # Local deletion only. Remote revocation here would invalidate the transferred session.
        oauth_manager.store.delete(account_id)
        with SessionLocal() as db, db.begin():
            local = db.get(RuntimeAccount, account_id)
            if local:
                local.active, local.state = False, "DISCONNECTED"
        print(f"Connected securely to {origin} for workspace {args.workspace_id}.")
        print(
            "The hosted runtime now owns this connection. "
            "No credentials were printed or exported to a file."
        )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except httpx.HTTPError:
        raise SystemExit(
            "The hosted connection could not be reached. No confirmation was received."
        ) from None
