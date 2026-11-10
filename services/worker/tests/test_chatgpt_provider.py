from __future__ import annotations

import json
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
from typing import Any

import httpx
import pytest
from daftar_api.config import Settings
from daftar_api.oauth import oauth_manager
from daftar_api.planning import ManagerOutline
from daftar_worker.chatgpt_provider import ChatGPTPlanningProvider
from daftar_worker.provider import ProviderError


def test_specialists_serialize_shared_account_refresh(monkeypatch: pytest.MonkeyPatch) -> None:
    """Real concurrent calls, with explicitly fake credentials and no network or DB."""
    from daftar_worker import chatgpt_provider

    active = 0
    peak = 0
    calls = 0
    guard = threading.Lock()
    start = threading.Barrier(2)

    class SessionFixture:
        def begin(self) -> Any:
            return nullcontext()

    async def access_token(_db: Any, _account: Any) -> tuple[None, str]:
        nonlocal active, peak, calls
        with guard:
            active += 1
            peak = max(peak, active)
            calls += 1
        time.sleep(0.03)
        with guard:
            active -= 1
        return None, "explicit-token-fixture"

    monkeypatch.setattr(chatgpt_provider, "SessionLocal", lambda: nullcontext(SessionFixture()))
    monkeypatch.setattr(oauth_manager, "access_token", access_token)

    def load() -> str:
        start.wait(timeout=3)
        return ChatGPTPlanningProvider(settings())._load_token()

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(load) for _ in range(2)]
        assert [future.result(timeout=5) for future in futures] == ["explicit-token-fixture"] * 2
    assert calls == 2 and peak == 1


OUTLINE = {
    "problem_statement": "Fix the chart layout",
    "goals": ["Readable on phones"],
    "scope": ["Chart"],
    "architecture_overview": "Keep the existing component",
    "components": [{"name": "Chart", "responsibility": "Display contributions"}],
    "proposed_milestones": [{"name": "Fix", "outcome": "Responsive chart"}],
}


def settings() -> Settings:
    return Settings(
        _env_file=None,
        planning_provider="chatgpt",
        planning_account_id=uuid.uuid4(),
        planning_workspace_id=uuid.uuid4(),
        planning_model="account-catalog-model",
    )


def stream(events: list[dict[str, object]]) -> bytes:
    return "".join("data: " + json.dumps(event) + "\n\n" for event in events).encode()


def test_direct_plan_inference_validates_schema_and_waits_for_completion() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        assert str(request.url) == "https://api.openai.com/v1/responses"
        assert request.headers["authorization"] == "Bearer protected-token"
        assert body["model"] == "account-catalog-model"
        assert body["store"] is False and body["stream"] is True
        assert (
            not {"max_output_tokens", "temperature", "tools", "previous_response_id"} & body.keys()
        )
        return httpx.Response(
            200,
            content=stream(
                [
                    {
                        "type": "response.reasoning_text.delta",
                        "delta": "must never become plan text",
                    },
                    {"type": "response.output_text.delta", "delta": json.dumps(OUTLINE)},
                    {
                        "type": "response.completed",
                        "response": {
                            "usage": {"input_tokens": 5, "output_tokens": 8, "total_tokens": 13}
                        },
                    },
                ]
            ),
        )

    provider = ChatGPTPlanningProvider(
        settings(), token_loader=lambda: "protected-token", transport=httpx.MockTransport(handler)
    )
    result = provider.create_manager_outline("Fix chart", prior_plan=None, revision_feedback=None)
    assert result.value.problem_statement == OUTLINE["problem_statement"]
    assert result.usage.total_tokens == 13


@pytest.mark.parametrize(
    ("events", "code"),
    [
        (
            [{"type": "response.output_text.delta", "delta": json.dumps(OUTLINE)}],
            "CHATGPT_INCOMPLETE_STREAM",
        ),
        (
            [{"type": "response.output_text.delta", "delta": "{}"}, {"type": "response.completed"}],
            "INVALID_STRUCTURED_OUTPUT",
        ),
        (
            [
                {
                    "type": "response.failed",
                    "response": {
                        "error": {
                            "code": "subscription_sharing_usage_limit_exceeded",
                            "message": "private-details",
                        }
                    },
                }
            ],
            "CHATGPT_USAGE_UNAVAILABLE",
        ),
        ([{"type": "response.incomplete"}], "CHATGPT_RESPONSE_FAILED"),
        ([{"type": "response.refusal.done"}], "CHATGPT_RESPONSE_FAILED"),
    ],
)
def test_partial_invalid_refused_and_usage_limited_plans_never_succeed(
    events: list[dict[str, object]], code: str
) -> None:
    provider = ChatGPTPlanningProvider(
        settings(),
        token_loader=lambda: "token",
        transport=httpx.MockTransport(lambda _: httpx.Response(200, content=stream(events))),
    )
    with pytest.raises(ProviderError) as error:
        provider._generate("test", ManagerOutline)
    assert error.value.code == code
    assert "private-details" not in str(error.value)


def test_call_budget_stops_before_another_provider_request() -> None:
    provider = ChatGPTPlanningProvider(
        settings(), token_loader=lambda: pytest.fail("Must not request token")
    )
    provider._calls_used = provider.settings.max_planning_calls_per_run
    with pytest.raises(ProviderError, match="request limit"):
        provider._generate("test", ManagerOutline)


@pytest.mark.parametrize("status", [401, 403, 404, 429, 503])
def test_http_failures_are_sanitized(status: int) -> None:
    provider = ChatGPTPlanningProvider(
        settings(),
        token_loader=lambda: "token",
        transport=httpx.MockTransport(
            lambda _: httpx.Response(status, text="private-response-and-token")
        ),
    )
    with pytest.raises(ProviderError) as error:
        provider._generate("test", ManagerOutline)
    assert "private-response" not in str(error.value)
    assert error.value.transient == (status in {429, 503})


@pytest.mark.parametrize(("budget", "succeeds"), [(1_048_576, False), (16_777_216, True)])
def test_code_proposals_can_use_a_larger_bounded_stream_budget(budget: int, succeeds: bool) -> None:
    # SSE metadata/reasoning may be large even when the validated final object is small.
    events: list[dict[str, object]] = [
        {"type": "response.reasoning_text.delta", "delta": "x" * 1_048_576},
        {"type": "response.output_text.delta", "delta": json.dumps(OUTLINE)},
        {"type": "response.completed"},
    ]
    provider = ChatGPTPlanningProvider(
        settings(),
        token_loader=lambda: "token",
        max_response_bytes=budget,
        transport=httpx.MockTransport(lambda _: httpx.Response(200, content=stream(events))),
    )
    if succeeds:
        assert (
            provider._generate("test", ManagerOutline).value.problem_statement
            == OUTLINE["problem_statement"]
        )
    else:
        with pytest.raises(ProviderError) as error:
            provider._generate("test", ManagerOutline)
        assert error.value.code == "CHATGPT_RESPONSE_LIMIT"


def test_code_timeout_override_keeps_planning_timeout_independent() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.extensions["timeout"]["read"] == 600
        return httpx.Response(
            200,
            content=stream(
                [
                    {"type": "response.output_text.delta", "delta": json.dumps(OUTLINE)},
                    {"type": "response.completed"},
                ]
            ),
        )

    configured = settings()
    provider = ChatGPTPlanningProvider(
        configured,
        token_loader=lambda: "token",
        timeout_seconds=600,
        transport=httpx.MockTransport(handler),
    )
    assert provider._generate("test", ManagerOutline).value.problem_statement
    assert configured.llm_timeout_seconds == 60
