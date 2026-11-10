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


@pytest.mark.parametrize("roles", [["api"], ["api", "planning"], ["api", "pipeline"]])
def test_migration_initializes_planning_checkpoints_before_starting_workers(
    roles: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    from unittest.mock import Mock

    from daftar_worker.hosted import migrate_database

    upgrade, run = Mock(), Mock()
    monkeypatch.setattr("alembic.command.upgrade", upgrade)
    monkeypatch.setattr("daftar_worker.hosted.subprocess.run", run)
    migrate_database(roles)
    upgrade.assert_called_once()
    if "planning" in roles or "pipeline" in roles:
        run.assert_called_once_with(
            [sys.executable, "-m", "daftar_worker.cli", "--setup-checkpoints"], check=True
        )
    else:
        run.assert_not_called()
