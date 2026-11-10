from __future__ import annotations

import httpx
import pytest
from daftar_api.errors import ApiError
from daftar_api.github_provider import write


def test_publication_transport_never_replays_or_follows_redirects() -> None:
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        assert request.url.host == "api.github.com" and request.method == "POST"
        assert request.headers["Authorization"] == "Bearer explicit-fixture-secret"
        raise httpx.ReadTimeout("Explicit ambiguous fixture", request=request)

    with pytest.raises(ApiError) as result:
        write(
            "/repos/fixture/repo/git/refs",
            "explicit-fixture-secret",
            {},
            transport=httpx.MockTransport(handler),
        )
    assert result.value.code == "GITHUB_WRITE_UNCERTAIN" and len(calls) == 1
    assert "explicit-fixture-secret" not in result.value.message
    with pytest.raises(ApiError) as result:
        write(
            "https://other.example/git/refs",
            "explicit-fixture-secret",
            {},
            transport=httpx.MockTransport(handler),
        )
    assert result.value.code == "GITHUB_WRITE_PATH" and len(calls) == 1


def test_publication_transport_bounds_success_and_sanitizes_refusals() -> None:
    for status, body in [
        (403, b"explicit-fixture-secret"),
        (302, b"redirect"),
        (200, b"x" * 4_000_001),
    ]:

        def handler(
            request: httpx.Request, status_code: int = status, payload: bytes = body
        ) -> httpx.Response:
            return httpx.Response(
                status_code, content=payload, headers={"Location": "https://other.example"}
            )

        with pytest.raises(ApiError) as result:
            write(
                "/repos/fixture/repo/pulls",
                "explicit-fixture-secret",
                {},
                transport=httpx.MockTransport(handler),
            )
        assert "explicit-fixture-secret" not in result.value.message
