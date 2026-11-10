from __future__ import annotations

import asyncio
import json
import threading
import time
from collections.abc import Callable
from typing import Any

import httpx
from daftar_api.config import Settings
from daftar_api.db import SessionLocal
from daftar_api.errors import ApiError
from daftar_api.oauth import oauth_manager
from daftar_api.planning import ProviderUsage
from pydantic import BaseModel, ValidationError

from daftar_worker.provider import GeneratedArtifact, ProviderError, StructuredPlanningPrompts

RESPONSES_URL = "https://api.openai.com/v1/responses"
MAX_RESPONSE_BYTES = 1_048_576
_credential_lock = threading.Lock()


class ChatGPTPlanningProvider(StructuredPlanningPrompts):
    """Direct SIWC inference for one explicitly authorized self-hosted workspace.

    Credentials remain in the existing OS credential store. This provider never invokes Codex,
    executes tools, falls back to an API key, or treats a partial stream as a completed plan.
    """

    name = "chatgpt_plan"

    def __init__(
        self,
        settings: Settings,
        *,
        token_loader: Callable[[], str] | None = None,
        transport: httpx.BaseTransport | None = None,
        cancelled: Callable[[], bool] | None = None,
        max_response_bytes: int = MAX_RESPONSE_BYTES,
        timeout_seconds: float | None = None,
    ) -> None:
        if not all(
            (settings.planning_account_id, settings.planning_workspace_id, settings.planning_model)
        ):
            raise ProviderError(
                "CHATGPT_PLANNING_NOT_CONFIGURED",
                "Select a ChatGPT account, workspace, and planning model",
                transient=False,
            )
        self.settings = settings
        self._token_loader = token_loader or self._load_token
        self._transport = transport
        self._calls_used = 0
        self._cancelled = cancelled or (lambda: False)
        self._max_response_bytes = max_response_bytes
        self._timeout_seconds = timeout_seconds or settings.llm_timeout_seconds

    def _load_token(self) -> str:
        async def load() -> str:
            with SessionLocal() as db, db.begin():
                _account, token = await oauth_manager.access_token(
                    db, self.settings.planning_account_id
                )
                return token

        try:
            # Two specialists can share one account. Keep its short credential/refresh
            # transaction serial while allowing their model requests to overlap.
            with _credential_lock:
                return asyncio.run(load())
        except ApiError as exc:
            raise ProviderError(
                exc.code,
                "Reconnect the selected ChatGPT planning account"
                if exc.status_code != 503
                else "ChatGPT authorization is temporarily busy",
                transient=exc.status_code == 503,
            ) from None

    def start_run(self) -> None:
        self._calls_used = 0

    def _generate[ArtifactT: BaseModel](
        self, prompt: str, schema: type[ArtifactT]
    ) -> GeneratedArtifact[ArtifactT]:
        if self._calls_used >= self.settings.max_planning_calls_per_run:
            raise ProviderError(
                "PLANNING_CALL_LIMIT_REACHED", "Planning reached its request limit", transient=False
            )
        self._calls_used += 1
        if self._cancelled():
            raise ProviderError("BUILD_CANCELLED", "Code generation was cancelled", transient=False)
        token = self._token_loader()
        body = {
            "model": self.settings.planning_model,
            "store": False,
            "stream": True,
            "instructions": (
                "Return a JSON object matching the supplied schema. "
                "Do not use tools or reveal private reasoning."
            ),
            "input": [
                {
                    "role": "user",
                    "content": prompt + "\nJSON SCHEMA:\n" + json.dumps(schema.model_json_schema()),
                }
            ],
            "text": {"format": {"type": "json_object"}},
        }
        started = time.monotonic()
        text: list[str] = []
        size = 0
        completed = False
        usage: dict[str, Any] = {}
        try:
            with (
                httpx.Client(timeout=self._timeout_seconds, transport=self._transport) as client,
                client.stream(
                    "POST", RESPONSES_URL, headers={"Authorization": f"Bearer {token}"}, json=body
                ) as response,
            ):
                if response.status_code >= 400:
                    raise self._http_error(response.status_code)
                for line in response.iter_lines():
                    if self._cancelled():
                        raise ProviderError(
                            "BUILD_CANCELLED", "Code generation was cancelled", transient=False
                        )
                    size += len(line.encode())
                    if size > self._max_response_bytes:
                        raise ProviderError(
                            "CHATGPT_RESPONSE_LIMIT",
                            "ChatGPT response exceeded its size limit",
                            transient=True,
                        )
                    if time.monotonic() - started > self._timeout_seconds:
                        raise ProviderError(
                            "CHATGPT_RESPONSE_TIMEOUT",
                            "ChatGPT response exceeded its time limit",
                            transient=True,
                        )
                    if not line.startswith("data:"):
                        continue
                    raw = line[5:].strip()
                    if raw == "[DONE]":
                        break
                    event = json.loads(raw)
                    kind = event.get("type")
                    if kind == "response.output_text.delta":
                        delta = event.get("delta")
                        if not isinstance(delta, str):
                            raise ValueError("Invalid text delta")
                        text.append(delta)
                    elif kind == "response.completed":
                        completed = True
                        usage = event.get("response", {}).get("usage") or {}
                        break
                    elif kind in {
                        "error",
                        "response.failed",
                        "response.incomplete",
                        "response.refusal.done",
                    }:
                        error = event.get("error") or event.get("response", {}).get("error") or {}
                        code = error.get("code", "")
                        if code in {
                            "subscription_sharing_usage_limit_exceeded",
                            "subscription_sharing_usage_unavailable",
                        }:
                            raise ProviderError(
                                "CHATGPT_USAGE_UNAVAILABLE",
                                "ChatGPT plan usage is unavailable; check the selected account",
                                transient=False,
                            )
                        raise ProviderError(
                            "CHATGPT_RESPONSE_FAILED",
                            "ChatGPT did not complete the planning response",
                            transient=False,
                        )
        except httpx.HTTPError:
            raise ProviderError(
                "CHATGPT_CONNECTION_LOST", "Connection to ChatGPT was interrupted", transient=True
            ) from None
        except (ValueError, TypeError, AttributeError):
            raise ProviderError(
                "CHATGPT_PROTOCOL_ERROR",
                "ChatGPT returned an invalid planning stream",
                transient=True,
            ) from None
        if not completed:
            raise ProviderError(
                "CHATGPT_INCOMPLETE_STREAM",
                "ChatGPT stream ended before completion",
                transient=True,
            )
        try:
            value = schema.model_validate_json("".join(text))
            if not isinstance(usage, dict):
                raise ValueError("Invalid usage")
            measured = ProviderUsage(
                prompt_tokens=usage.get("input_tokens"),
                output_tokens=usage.get("output_tokens"),
                total_tokens=usage.get("total_tokens"),
            )
        except (ValidationError, ValueError):
            raise ProviderError(
                "INVALID_STRUCTURED_OUTPUT",
                "ChatGPT returned a plan that failed validation",
                transient=True,
            ) from None
        return GeneratedArtifact(value=value, usage=measured)

    @staticmethod
    def _http_error(status: int) -> ProviderError:
        if status in {401, 403}:
            return ProviderError(
                "REAUTHENTICATION_REQUIRED",
                "Reconnect the selected ChatGPT account",
                transient=False,
            )
        if status == 429:
            return ProviderError(
                "CHATGPT_RATE_LIMITED", "ChatGPT usage is temporarily limited", transient=True
            )
        if status == 404:
            return ProviderError(
                "CHATGPT_MODEL_UNAVAILABLE",
                "The selected planning model is unavailable",
                transient=False,
            )
        return ProviderError(
            "CHATGPT_REQUEST_FAILED",
            "ChatGPT rejected the planning request",
            transient=status >= 500,
        )
