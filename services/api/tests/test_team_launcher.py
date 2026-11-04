import runpy
import sys
from pathlib import Path

import pytest


@pytest.mark.parametrize("roles", [[], ["api", "api"], ["unknown"], ["api", ""]])
def test_team_launcher_rejects_invalid_roles(roles: list[str]) -> None:
    launcher = runpy.run_path(str(Path(__file__).resolve().parents[3] / "scripts/run-team.py"))
    with pytest.raises(ValueError):
        launcher["commands"](roles)


def test_team_launcher_uses_existing_processes_and_keeps_secrets_out_of_arguments() -> None:
    launcher = runpy.run_path(str(Path(__file__).resolve().parents[3] / "scripts/run-team.py"))
    selected = launcher["commands"](["api", "planning", "source", "verification", "web"])
    assert [role for role, _ in selected] == ["api", "planning", "source", "verification", "web"]
    assert all(command[0] == sys.executable for _, command in selected)
    assert "--env-file" in selected[0][1]
    assert selected[0][1][-4:] == ["--host", "127.0.0.1", "--port", "8002"]
    assert selected[1][1][-1].endswith("run-team-worker.py")
    assert selected[2][1][-1].endswith("run-team-builds.py")
    assert selected[3][1][-1].endswith("run-team-verification.py")
    assert selected[4][1][-1] == "--web-child"
    assert "token" not in str(selected).lower()
