"""Supervise the real API and selected queue workers independently of a chat session."""

from __future__ import annotations

import argparse
import contextlib
import os
import signal
import subprocess
import sys
import threading
import time

ROLES = {
    "planning": "daftar_worker.cli",
    "source": "daftar_worker.team_build_worker",
    "verification": "daftar_worker.verification_worker",
    "pipeline": "daftar_worker.pipeline",
}


def service_commands(roles: list[str], port: int) -> list[tuple[str, list[str]]]:
    if not roles or len(set(roles)) != len(roles) or any(r not in {"api", *ROLES} for r in roles):
        raise ValueError("Select unique api/planning/source/verification/pipeline roles")
    if not 1 <= port <= 65535:
        raise ValueError("PORT must be a valid TCP port")
    return [
        (
            role,
            [
                sys.executable,
                "-m",
                "uvicorn",
                "daftar_api.hosted:create_hosted_web_app",
                "--factory",
                "--host",
                "0.0.0.0",
                "--port",
                str(port),
                "--timeout-graceful-shutdown",
                "5",
            ]
            if role == "api"
            else [sys.executable, "-m", ROLES[role]],
        )
        for role in roles
    ]


def supervise(commands: list[tuple[str, list[str]]], stop: threading.Event) -> int:
    children: list[tuple[str, subprocess.Popen[bytes]]] = []
    result = 0
    try:
        for role, command in commands:
            if stop.is_set():
                break
            children.append((role, subprocess.Popen(command, start_new_session=True)))
        while not stop.wait(0.5):
            ended = [
                (role, child.returncode) for role, child in children if child.poll() is not None
            ]
            if ended:
                # Never keep a healthy HTTP shell while a requested worker has died.
                print(f"Daftar service stopped: {ended[0][0]}", file=sys.stderr)
                result = 1
                break
    finally:
        for _, child in children:
            if child.poll() is None:
                with contextlib.suppress(ProcessLookupError):
                    os.killpg(child.pid, signal.SIGTERM)
        deadline = time.monotonic() + 20
        for _, child in children:
            try:
                child.wait(timeout=max(0.1, deadline - time.monotonic()))
            except subprocess.TimeoutExpired:
                with contextlib.suppress(ProcessLookupError):
                    os.killpg(child.pid, signal.SIGKILL)
                child.wait()
    return result


def migrate_database(roles: list[str]) -> None:
    from alembic import command
    from alembic.config import Config

    command.upgrade(Config("services/api/alembic.ini"), "head")
    if "planning" in roles or "pipeline" in roles:
        # Checkpoint tables belong to LangGraph, not the application's Alembic schema.
        # Finish their idempotent setup before starting the API or claiming any jobs.
        subprocess.run(
            [sys.executable, "-m", "daftar_worker.cli", "--setup-checkpoints"], check=True
        )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--roles", default=os.environ.get("DAFTAR_SERVICE_ROLES", "api"))
    parser.add_argument("--migrate", action="store_true")
    args = parser.parse_args()
    roles = args.roles.split(",")
    commands = service_commands(roles, int(os.environ.get("PORT", "8000")))
    if args.migrate:
        migrate_database(roles)
    stop = threading.Event()
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    raise SystemExit(supervise(commands, stop))


if __name__ == "__main__":
    main()
