import sys
import threading

import pytest
from daftar_worker.hosted import service_commands, supervise


def test_service_roles_are_explicit_and_ports_are_validated() -> None:
    commands = service_commands(["api", "planning", "source"], 8000)
    assert len(commands) == 3
    assert "0.0.0.0" in commands[0][1]
    assert commands[2][1][-1] == "daftar_worker.team_build_worker"
    for roles in [[], ["api", "api"], ["arbitrary-command"]]:
        with pytest.raises(ValueError):
            service_commands(roles, 8000)
    with pytest.raises(ValueError):
        service_commands(["api"], 70000)


def test_failed_requested_worker_stops_the_service_instead_of_claiming_health() -> None:
    assert (
        supervise(
            [
                ("fixture-failed-worker", [sys.executable, "-c", "raise SystemExit(2)"]),
                ("fixture-idle-api", [sys.executable, "-c", "import time; time.sleep(30)"]),
            ],
            threading.Event(),
        )
        == 1
    )
