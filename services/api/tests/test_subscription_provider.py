from __future__ import annotations

import asyncio
import json
import uuid
from typing import Any

import httpx
import pytest
from daftar_api.chat_runtime import (
    ChatOperation,
    ChatRuntime,
    ProviderStreamError,
    ResponsesChatProvider,
)
from daftar_api.errors import ApiError


def test_plan_provider_lists_visible_models_and_never_sends_api_key() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["Authorization"] == "Bearer oauth-token"
        assert "api-key" not in {key.lower() for key in request.headers}
        return httpx.Response(
            200,
            json={
                "models": [
                    {"slug": "gpt-visible", "display_name": "Visible", "visibility": "list"},
                    {"slug": "gpt-hidden", "display_name": "Hidden", "visibility": "hidden"},
                ]
            },
        )

    provider = ResponsesChatProvider(httpx.MockTransport(handler))

    async def run() -> list[dict[str, str]]:
        return await provider.list_models("oauth-token")

    assert asyncio.run(run()) == [{"slug": "gpt-visible", "display_name": "Visible"}]


def test_plan_provider_stream_requires_terminal_completion() -> None:
    seen_body: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen_body.update(json.loads(request.content))
        stream = (
            'data: {"type":"response.output_text.delta","delta":"hello"}\n\n'
            'data: {"type":"response.completed","response":{"id":"resp_1"}}\n\n'
        )
        return httpx.Response(200, text=stream)

    provider = ResponsesChatProvider(httpx.MockTransport(handler))

    async def run() -> list[dict[str, object]]:
        return [
            event
            async for event in provider.stream(
                "oauth-token",
                "gpt-visible",
                [{"role": "user", "content": "hello"}],
                asyncio.Event(),
            )
        ]

    events = asyncio.run(run())
    assert [event["type"] for event in events] == [
        "response.output_text.delta",
        "response.completed",
    ]
    assert seen_body["store"] is False
    assert seen_body["stream"] is True
    assert "previous_response_id" not in seen_body
    assert "temperature" not in seen_body


def test_plan_provider_does_not_retry_usage_exhaustion() -> None:
    calls = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(429, json={"error": {"message": "usage limit exhausted"}})

    provider = ResponsesChatProvider(httpx.MockTransport(handler))

    async def run() -> str:
        try:
            _ = [
                event
                async for event in provider.stream(
                    "oauth-token",
                    "gpt-visible",
                    [{"role": "user", "content": "hi"}],
                    asyncio.Event(),
                )
            ]
        except ProviderStreamError as exc:
            return exc.code
        raise AssertionError("expected provider failure")

    assert asyncio.run(run()) == "USAGE_EXHAUSTED"
    assert calls == 1


def test_slow_chat_subscriber_is_bounded_and_interrupted() -> None:
    runtime = ChatRuntime()
    operation = ChatOperation(message_id=uuid.uuid4(), content="persisted")
    queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=1)
    queue.put_nowait({"type": "chat.delta"})
    operation.subscribers.add(queue)

    asyncio.run(runtime._publish(operation, {"type": "chat.delta", "delta": "next"}))

    event = queue.get_nowait()
    assert event["type"] == "chat.interrupted"
    assert event["error_code"] == "SLOW_SUBSCRIBER"
    assert queue not in operation.subscribers


def test_revoked_plan_token_requires_reauthentication() -> None:
    provider = ResponsesChatProvider(
        httpx.MockTransport(lambda _request: httpx.Response(401, json={"error": "revoked"}))
    )

    with pytest.raises(ApiError) as raised:
        asyncio.run(provider.list_models("revoked-token"))
    assert raised.value.code == "REAUTHENTICATION_REQUIRED"
