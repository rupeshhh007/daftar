"""Start the existing local team API, workers and web app with one command."""

from __future__ import annotations

import argparse
import os
import shutil
import signal
import socket
import sys
import threading
from pathlib import Path

from daftar_worker.hosted import supervise

ROOT = Path(__file__).resolve().parents[1]
ROLES = ("api", "planning", "source", "verification", "web")


def commands(roles: list[str]) -> list[tuple[str, list[str]]]:
    if not roles or len(set(roles)) != len(roles) or any(role not in ROLES for role in roles):
        raise ValueError("Choose unique roles from: " + ", ".join(ROLES))
    workers = {
        "planning": "run-team-worker.py",
        "source": "run-team-builds.py",
        "verification": "run-team-verification.py",
    }
    result = []
    for role in roles:
        if role == "api":
            command = [
                sys.executable,
                "-m",
                "uvicorn",
                "daftar_api.main:app",
                "--env-file",
                str(ROOT / ".env.team.local"),
                "--host",
                "127.0.0.1",
                "--port",
                "8002",
            ]
        elif role == "web":
            command = [sys.executable, str(Path(__file__).resolve()), "--web-child"]
        else:
            command = [sys.executable, str(ROOT / "scripts" / workers[role])]
        result.append((role, command))
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--roles", default=",".join(ROLES))
    parser.add_argument("--web-child", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    os.chdir(ROOT)
    if args.web_child:
        # Only public browser settings are set here. Server secrets are loaded by
        # the API/worker child processes, never into the frontend launch process.
        os.environ["VITE_TEAM_MODE"] = "true"
        os.environ["VITE_API_URL"] = "http://localhost:8002/api/v1"
        pnpm = shutil.which("pnpm")
        if pnpm is None:
            parser.error("pnpm is required to run the frontend")
        os.execv(pnpm, [pnpm, "--filter", "@daftar/web", "dev", "--port", "5175", "--strictPort"])
    try:
        selected = args.roles.split(",")
        launch = commands(selected)
    except ValueError as error:
        parser.error(str(error))
    if not (ROOT / ".env.team.local").is_file():
        parser.error("Configure the ignored .env.team.local before starting Daftar")
    if "web" in selected and shutil.which("pnpm") is None:
        parser.error("pnpm is required to run the frontend")
    for role, port in (("api", 8002), ("web", 5175)):
        if role in selected:
            with socket.socket() as check:
                if check.connect_ex(("127.0.0.1", port)) == 0:
                    parser.error(f"Port {port} is already in use; stop the existing {role} first")
    stop = threading.Event()
    for signum in (signal.SIGINT, signal.SIGTERM):
        signal.signal(signum, lambda _signal, _frame: stop.set())
    print("Starting Daftar: " + ", ".join(selected), flush=True)
    if "web" in selected:
        print("Open http://localhost:5175/app — Ctrl+C stops the stack.", flush=True)
    return supervise(launch, stop)


if __name__ == "__main__":
    raise SystemExit(main())
