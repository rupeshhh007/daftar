from __future__ import annotations

import asyncio
import json
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from daftar_api.config import get_settings
from daftar_api.db import SessionLocal
from daftar_api.domain import ChatMessageRole, ChatMessageState
from daftar_api.errors import ApiError
from daftar_api.models import ChatConversation, ChatMessage, UsageRecord
from daftar_api.oauth import OAuthManager, oauth_manager

RESPONSES_URL = "https://api.openai.com/v1/responses"
MODELS_URL = "https://api.openai.com/v1/models"


class ProviderStreamError(Exception):
    def __init__(self, code: str, message: str) -> None:
        self.code = code
        super().__init__(message)


class ResponsesChatProvider:
    def __init__(self, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self._transport = transport

    async def list_models(self, access_token: str) -> list[dict[str, str]]:
        async with httpx.AsyncClient(timeout=20, transport=self._transport) as client:
            response = await client.get(
                MODELS_URL, headers={"Authorization": f"Bearer {access_token}"}
            )
        if response.status_code in {401, 403}:
            raise ApiError(401, "REAUTHENTICATION_REQUIRED", "ChatGPT authorization was rejected")
        if response.status_code >= 400:
            raise ApiError(502, "PROVIDER_TEMPORARY_FAILURE", "Model catalog is unavailable")
        models = response.json().get("models", [])
        return [
            {"slug": str(item["slug"]), "display_name": str(item["display_name"])}
            for item in models
            if item.get("visibility") == "list" and item.get("slug") and item.get("display_name")
        ]

    async def stream(
        self,
        access_token: str,
        model: str,
        history: list[dict[str, str]],
        cancel: asyncio.Event,
    ) -> AsyncIterator[dict[str, Any]]:
        if cancel.is_set():
            return
        body = {
            "model": model,
            "input": history,
            "store": False,
            "stream": True,
        }
        try:
            async with (
                httpx.AsyncClient(timeout=None, transport=self._transport) as client,
                client.stream(
                    "POST",
                    RESPONSES_URL,
                    headers={
                        "Authorization": f"Bearer {access_token}",
                        "Content-Type": "application/json",
                    },
                    json=body,
                ) as response,
            ):
                if response.status_code >= 400:
                    raw = (await response.aread()).decode(errors="replace")
                    code = _provider_http_error_code(response.status_code, raw)
                    raise ProviderStreamError(code, "ChatGPT inference request failed")
                async for line in response.aiter_lines():
                    if cancel.is_set():
                        return
                    if not line.startswith("data:"):
                        continue
                    data = line.removeprefix("data:").strip()
                    if not data or data == "[DONE]":
                        continue
                    try:
                        yield dict(json.loads(data))
                    except (json.JSONDecodeError, TypeError) as exc:
                        raise ProviderStreamError(
                            "PROVIDER_PROTOCOL_ERROR",
                            "Provider returned an invalid stream event",
                        ) from exc
        except httpx.HTTPError as exc:
            raise ProviderStreamError(
                "PROVIDER_CONNECTION_LOST", "Connection to the provider was lost"
            ) from exc


def _provider_http_error_code(status_code: int, raw: str) -> str:
    lowered = raw.lower()
    if status_code in {401, 403}:
        return "REAUTHENTICATION_REQUIRED"
    if status_code == 404:
        return "MODEL_UNAVAILABLE"
    if status_code == 429 and any(word in lowered for word in ("usage", "limit", "exhaust")):
        return "USAGE_EXHAUSTED"
    if status_code == 429:
        return "PROVIDER_RATE_LIMITED"
    return "PROVIDER_TEMPORARY_FAILURE" if status_code >= 500 else "PROVIDER_REJECTED_REQUEST"


@dataclass
class ChatOperation:
    message_id: uuid.UUID
    content: str = ""
    subscribers: set[asyncio.Queue[dict[str, Any]]] = field(default_factory=set)
    cancel: asyncio.Event = field(default_factory=asyncio.Event)
    task: asyncio.Task[None] | None = None
    terminal: dict[str, Any] | None = None


class ChatRuntime:
    def __init__(
        self,
        provider: ResponsesChatProvider | None = None,
        oauth: OAuthManager | None = None,
    ) -> None:
        self.provider = provider or ResponsesChatProvider()
        self.oauth = oauth or oauth_manager
        self._operations: dict[uuid.UUID, ChatOperation] = {}
        self._lock = asyncio.Lock()
        self._generation_slots = asyncio.Semaphore(get_settings().runtime_max_chat_generations)

    async def models(self, db: Session) -> list[dict[str, str]]:
        _account, token = await self.oauth.access_token(db)
        return await self.provider.list_models(token)

    async def subscribe(self, message_id: uuid.UUID) -> AsyncIterator[dict[str, Any]]:
        operation = await self._operation(message_id)
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(
            maxsize=get_settings().runtime_chat_subscriber_queue_size
        )
        operation.subscribers.add(queue)
        await queue.put(
            {"type": "chat.snapshot", "message_id": str(message_id), "content": operation.content}
        )
        if operation.terminal:
            await queue.put(operation.terminal)
        try:
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=15)
                except TimeoutError:
                    yield {"type": "chat.heartbeat", "message_id": str(message_id)}
                    continue
                yield event
                if event["type"] in {
                    "chat.completed",
                    "chat.failed",
                    "chat.cancelled",
                    "chat.interrupted",
                }:
                    return
        finally:
            operation.subscribers.discard(queue)
            if operation.terminal and not operation.subscribers:
                async with self._lock:
                    if self._operations.get(message_id) is operation:
                        self._operations.pop(message_id, None)

    async def cancel(self, message_id: uuid.UUID) -> None:
        async with self._lock:
            operation = self._operations.get(message_id)
            if operation is None:
                state = await asyncio.to_thread(_cancel_pending_message, message_id)
                if state in {
                    ChatMessageState.COMPLETED.value,
                    ChatMessageState.CANCELLED.value,
                    ChatMessageState.FAILED.value,
                    ChatMessageState.INTERRUPTED.value,
                }:
                    return
                raise ApiError(409, "CHAT_GENERATION_NOT_ACTIVE", "Chat generation is not active")
            if operation.terminal:
                return
        operation.cancel.set()

    async def _operation(self, message_id: uuid.UUID) -> ChatOperation:
        async with self._lock:
            existing = self._operations.get(message_id)
            if existing:
                return existing
            state, content = await asyncio.to_thread(_message_state_and_content, message_id)
            active_operations = sum(
                1
                for item in self._operations.values()
                if item.task is not None and not item.task.done()
            )
            if (
                state == ChatMessageState.PENDING.value
                and active_operations >= get_settings().runtime_max_chat_generations * 4
            ):
                raise ApiError(
                    429,
                    "CHAT_CONCURRENCY_LIMIT",
                    "Too many chat generations are queued; wait for an active response",
                )
            operation = ChatOperation(message_id=message_id, content=content)
            self._operations[message_id] = operation
            if state == ChatMessageState.PENDING.value:
                operation.task = asyncio.create_task(self._run(operation))
            elif state == ChatMessageState.STREAMING.value:
                await asyncio.to_thread(
                    _finish_message,
                    message_id,
                    ChatMessageState.INTERRUPTED.value,
                    "INTERRUPTED_STREAM",
                    content,
                    None,
                )
                operation.terminal = {
                    "type": "chat.interrupted",
                    "message_id": str(message_id),
                    "content": content,
                    "error_code": "INTERRUPTED_STREAM",
                }
            else:
                event_type = {
                    ChatMessageState.COMPLETED.value: "chat.completed",
                    ChatMessageState.CANCELLED.value: "chat.cancelled",
                    ChatMessageState.FAILED.value: "chat.failed",
                    ChatMessageState.INTERRUPTED.value: "chat.interrupted",
                }.get(state, "chat.failed")
                operation.terminal = {
                    "type": event_type,
                    "message_id": str(message_id),
                    "content": content,
                }
            return operation

    async def _run(self, operation: ChatOperation) -> None:
        async with self._generation_slots:
            await self._run_with_slot(operation)

    async def _run_with_slot(self, operation: ChatOperation) -> None:
        started = datetime.now(UTC)
        response_id: str | None = None
        completed = False
        usage: dict[str, int | None] = {}
        try:
            conversation_id, model, history = await asyncio.to_thread(
                _prepare_generation, operation.message_id
            )
            del conversation_id
            with SessionLocal() as db:
                _account, token = await self.oauth.access_token(db)
                db.commit()
            async for event in self.provider.stream(token, model, history, operation.cancel):
                event_type = event.get("type")
                if operation.cancel.is_set():
                    break
                if event_type == "response.output_text.delta":
                    delta = str(event.get("delta", ""))
                    if delta:
                        operation.content += delta
                        await asyncio.to_thread(
                            _persist_delta, operation.message_id, operation.content
                        )
                        await self._publish(
                            operation,
                            {
                                "type": "chat.delta",
                                "message_id": str(operation.message_id),
                                "delta": delta,
                            },
                        )
                elif event_type == "response.completed":
                    completed = True
                    response = event.get("response") or {}
                    response_id = response.get("id")
                    raw_usage = response.get("usage") or {}
                    usage = {
                        "input_tokens": raw_usage.get("input_tokens"),
                        "output_tokens": raw_usage.get("output_tokens"),
                    }
                    break
                elif event_type in {"response.failed", "response.incomplete"}:
                    response = event.get("response") or {}
                    error = response.get("error") or {}
                    raise ProviderStreamError(
                        str(error.get("code") or "INCOMPLETE_RESPONSE"),
                        "Provider did not complete the response",
                    )

            if operation.cancel.is_set():
                terminal = {
                    "type": "chat.cancelled",
                    "message_id": str(operation.message_id),
                    "content": operation.content,
                }
                await asyncio.to_thread(
                    _finish_message,
                    operation.message_id,
                    ChatMessageState.CANCELLED.value,
                    "USER_CANCELLED",
                    operation.content,
                    None,
                )
                status = "CANCELLED"
            elif completed:
                terminal = {
                    "type": "chat.completed",
                    "message_id": str(operation.message_id),
                    "content": operation.content,
                }
                await asyncio.to_thread(
                    _finish_message,
                    operation.message_id,
                    ChatMessageState.COMPLETED.value,
                    None,
                    operation.content,
                    response_id,
                )
                status = "COMPLETED"
            else:
                raise ProviderStreamError("INTERRUPTED_STREAM", "Stream ended before completion")
        except ProviderStreamError as exc:
            state = (
                ChatMessageState.INTERRUPTED.value
                if exc.code in {"PROVIDER_CONNECTION_LOST", "INTERRUPTED_STREAM"}
                else ChatMessageState.FAILED.value
            )
            terminal = {
                "type": "chat.interrupted"
                if state == ChatMessageState.INTERRUPTED.value
                else "chat.failed",
                "message_id": str(operation.message_id),
                "content": operation.content,
                "error_code": exc.code,
            }
            await asyncio.to_thread(
                _finish_message, operation.message_id, state, exc.code, operation.content, None
            )
            status = state
        except ApiError as exc:
            terminal = {
                "type": "chat.failed",
                "message_id": str(operation.message_id),
                "content": operation.content,
                "error_code": exc.code,
            }
            await asyncio.to_thread(
                _finish_message,
                operation.message_id,
                ChatMessageState.FAILED.value,
                exc.code,
                operation.content,
                None,
            )
            status = "FAILED"
        except Exception:
            terminal = {
                "type": "chat.failed",
                "message_id": str(operation.message_id),
                "content": operation.content,
                "error_code": "CHAT_RUNTIME_ERROR",
            }
            await asyncio.to_thread(
                _finish_message,
                operation.message_id,
                ChatMessageState.FAILED.value,
                "CHAT_RUNTIME_ERROR",
                operation.content,
                None,
            )
            status = "FAILED"
        operation.terminal = terminal
        await asyncio.to_thread(
            _record_usage,
            operation.message_id,
            status,
            started,
            usage.get("input_tokens"),
            usage.get("output_tokens"),
        )
        await self._publish(operation, terminal)

    async def _publish(self, operation: ChatOperation, event: dict[str, Any]) -> None:
        for queue in tuple(operation.subscribers):
            try:
                queue.put_nowait(event)
            except asyncio.QueueFull:
                operation.subscribers.discard(queue)
                while not queue.empty():
                    queue.get_nowait()
                queue.put_nowait(
                    {
                        "type": "chat.interrupted",
                        "message_id": str(operation.message_id),
                        "content": operation.content,
                        "error_code": "SLOW_SUBSCRIBER",
                    }
                )


def create_message_pair(
    db: Session,
    conversation_id: uuid.UUID,
    content: str,
    idempotency_key: str,
) -> tuple[ChatMessage, ChatMessage, bool]:
    conversation = db.scalar(
        select(ChatConversation).where(ChatConversation.id == conversation_id).with_for_update()
    )
    if conversation is None:
        raise ApiError(404, "CONVERSATION_NOT_FOUND", "Conversation was not found")
    existing = db.scalar(
        select(ChatMessage).where(
            ChatMessage.conversation_id == conversation_id,
            ChatMessage.idempotency_key == idempotency_key,
        )
    )
    if existing:
        if existing.content != content:
            raise ApiError(
                409, "IDEMPOTENCY_KEY_REUSED", "Idempotency key was reused with different content"
            )
        assistant = db.scalar(
            select(ChatMessage).where(
                ChatMessage.conversation_id == conversation_id,
                ChatMessage.seq == existing.seq + 1,
                ChatMessage.role == ChatMessageRole.ASSISTANT.value,
            )
        )
        if assistant is None:
            raise ApiError(500, "CHAT_STATE_INVALID", "Idempotent message pair is incomplete")
        return existing, assistant, False
    active = db.scalar(
        select(ChatMessage.id).where(
            ChatMessage.conversation_id == conversation_id,
            ChatMessage.role == ChatMessageRole.ASSISTANT.value,
            ChatMessage.state.in_(
                [ChatMessageState.PENDING.value, ChatMessageState.STREAMING.value]
            ),
        )
    )
    if active is not None:
        raise ApiError(
            409,
            "CHAT_GENERATION_ACTIVE",
            "Wait for or cancel the active response before sending another message",
        )
    user = ChatMessage(
        conversation_id=conversation_id,
        seq=conversation.next_seq,
        role=ChatMessageRole.USER.value,
        state=ChatMessageState.COMPLETED.value,
        content=content,
        idempotency_key=idempotency_key,
        completed_at=datetime.now(UTC),
    )
    assistant = ChatMessage(
        conversation_id=conversation_id,
        seq=conversation.next_seq + 1,
        role=ChatMessageRole.ASSISTANT.value,
        state=ChatMessageState.PENDING.value,
        content="",
    )
    conversation.next_seq += 2
    conversation.updated_at = datetime.now(UTC)
    db.add_all([user, assistant])
    db.flush()
    return user, assistant, True


def _message_state(message_id: uuid.UUID) -> str:
    return _message_state_and_content(message_id)[0]


def _cancel_pending_message(message_id: uuid.UUID) -> str:
    with SessionLocal() as db, db.begin():
        message = db.scalar(
            select(ChatMessage).where(ChatMessage.id == message_id).with_for_update()
        )
        if message is None or message.role != ChatMessageRole.ASSISTANT.value:
            raise ApiError(404, "CHAT_MESSAGE_NOT_FOUND", "Assistant message was not found")
        if message.state == ChatMessageState.PENDING.value:
            message.state = ChatMessageState.CANCELLED.value
            message.error_code = "USER_CANCELLED"
            message.completed_at = datetime.now(UTC)
        return message.state


def _message_state_and_content(message_id: uuid.UUID) -> tuple[str, str]:
    with SessionLocal() as db:
        message = db.get(ChatMessage, message_id)
        if message is None or message.role != ChatMessageRole.ASSISTANT.value:
            raise ApiError(404, "CHAT_MESSAGE_NOT_FOUND", "Assistant message was not found")
        return message.state, message.content


def _prepare_generation(message_id: uuid.UUID) -> tuple[uuid.UUID, str, list[dict[str, str]]]:
    with SessionLocal() as db, db.begin():
        message = db.scalar(
            select(ChatMessage).where(ChatMessage.id == message_id).with_for_update()
        )
        if message is None:
            raise ApiError(404, "CHAT_MESSAGE_NOT_FOUND", "Assistant message was not found")
        if message.state != ChatMessageState.PENDING.value:
            raise ApiError(409, "CHAT_GENERATION_NOT_PENDING", "Chat generation is not pending")
        conversation = db.get(ChatConversation, message.conversation_id)
        if conversation is None:
            raise ApiError(404, "CONVERSATION_NOT_FOUND", "Conversation was not found")
        messages = db.scalars(
            select(ChatMessage)
            .where(
                ChatMessage.conversation_id == conversation.id,
                ChatMessage.seq < message.seq,
                ChatMessage.state == ChatMessageState.COMPLETED.value,
            )
            .order_by(ChatMessage.seq.desc())
            .limit(40)
        ).all()
        history = [
            {"role": item.role.lower(), "content": item.content} for item in reversed(messages)
        ]
        while sum(len(item["content"]) for item in history) > 100_000 and len(history) > 1:
            history.pop(0)
        message.state = ChatMessageState.STREAMING.value
        return conversation.id, conversation.model, history


def _persist_delta(message_id: uuid.UUID, content: str) -> None:
    with SessionLocal() as db, db.begin():
        message = db.get(ChatMessage, message_id)
        if message and message.state == ChatMessageState.STREAMING.value:
            message.content = content


def _finish_message(
    message_id: uuid.UUID,
    state: str,
    error_code: str | None,
    content: str,
    provider_response_id: str | None,
) -> None:
    with SessionLocal() as db, db.begin():
        message = db.get(ChatMessage, message_id)
        if message is None:
            return
        message.state = state
        message.error_code = error_code
        message.content = content
        message.provider_response_id = provider_response_id
        message.completed_at = datetime.now(UTC)


def _record_usage(
    message_id: uuid.UUID,
    status: str,
    started_at: datetime,
    input_tokens: int | None,
    output_tokens: int | None,
) -> None:
    with SessionLocal() as db, db.begin():
        message = db.get(ChatMessage, message_id)
        if message is None:
            return
        conversation = db.get(ChatConversation, message.conversation_id)
        if conversation is None:
            return
        db.add(
            UsageRecord(
                session_id=message_id,
                provider="chatgpt_plan",
                model=conversation.model,
                operation="CHAT",
                status=status,
                inference_turns=1,
                retry_count=0,
                input_tokens=input_tokens,
                output_tokens=output_tokens,
                separately_billed=False,
                started_at=started_at,
                ended_at=datetime.now(UTC),
            )
        )


chat_runtime = ChatRuntime()
