import runpy
from pathlib import Path

import pytest

helper = runpy.run_path(
    str(Path(__file__).resolve().parents[3] / "scripts/connect-hosted-account.py")
)


@pytest.mark.parametrize(
    "url",
    [
        "http://remote.example",
        "https://user:password@example.com",
        "https://example.com/path",
        "https://example.com?code=secret",
        "https://example.com#secret",
        "file:///tmp/host",
    ],
)
def test_transfer_helper_rejects_unsafe_destinations(url: str) -> None:
    with pytest.raises(ValueError):
        helper["trusted_origin"](url)


@pytest.mark.parametrize("url", ["https://daftar-team.onrender.com/", "http://127.0.0.1:8002"])
def test_transfer_helper_accepts_exact_https_or_explicit_loopback(url: str) -> None:
    assert helper["trusted_origin"](url) == url.rstrip("/")
