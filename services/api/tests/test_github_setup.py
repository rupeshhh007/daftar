from __future__ import annotations

import importlib.util
import stat
from pathlib import Path

import pytest
from cryptography.fernet import Fernet

script_path = Path(__file__).resolve().parents[3] / "scripts" / "configure-github.py"
spec = importlib.util.spec_from_file_location("github_setup", script_path)
assert spec and spec.loader
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)


def test_setup_preserves_other_settings_and_the_existing_encryption_key(tmp_path: Path) -> None:
    path = tmp_path / ".env.team.local"
    key = Fernet.generate_key().decode()
    path.write_text(f"DAFTAR_DEPLOYMENT_MODE=local\nDAFTAR_GITHUB_TOKEN_KEY={key}\n")
    setup.configure(path, "42", "daftar-workspace", "test-client", "test-secret")
    value = path.read_text()
    assert "DAFTAR_DEPLOYMENT_MODE=local" in value and f"DAFTAR_GITHUB_TOKEN_KEY={key}" in value
    assert "DAFTAR_GITHUB_CLIENT_SECRET=test-secret" in value
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    assert list(tmp_path.iterdir()) == [path]


def test_invalid_setup_does_not_overwrite_existing_settings(tmp_path: Path) -> None:
    path = tmp_path / ".env.team.local"
    original = "DAFTAR_DEPLOYMENT_MODE=local\n"
    path.write_text(original)
    with pytest.raises(ValueError):
        setup.configure(path, "not-an-id", "daftar-workspace", "test-client", "test-secret")
    assert path.read_text() == original
    with pytest.raises(ValueError):
        setup.configure(path, "42", "daftar-workspace", "test-client", "test-secret\nINJECTED=true")
    assert path.read_text() == original
