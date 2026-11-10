from __future__ import annotations

from typing import Any, ClassVar, cast

import pytest
from daftar_api.config import Settings
from daftar_api.planning import ManagerOutline
from daftar_worker.provider import GeminiPlanningProvider, ProviderError
from google.genai import errors, types


class InvalidResponse:
    parsed: ClassVar[dict[str, str]] = {"not": "a manager outline"}
    text: str | None = None
    usage_metadata = None


class FakeModels:
    def __init__(self) -> None:
        self.calls = 0
        self.config: object = None

    def generate_content(self, **kwargs: object) -> InvalidResponse:
        self.config = kwargs.get("config")
        self.calls += 1
        return InvalidResponse()


class FakeClient:
    def __init__(self) -> None:
        self.models = FakeModels()


def test_missing_credentials_fail_explicitly() -> None:
    with pytest.raises(ProviderError) as raised:
        GeminiPlanningProvider(Settings(GEMINI_API_KEY=None))
    assert raised.value.code == "GEMINI_CREDENTIALS_UNAVAILABLE"
    assert raised.value.transient is False


def test_invalid_structured_output_has_bounded_repair_attempts() -> None:
    provider = GeminiPlanningProvider(
        Settings(GEMINI_API_KEY="test", llm_max_retries=1, max_planning_calls_per_run=2)
    )
    client = FakeClient()
    provider._client = cast(Any, client)
    provider.start_run()
    with pytest.raises(ProviderError) as raised:
        provider._generate("test prompt", ManagerOutline)
    assert raised.value.code == "INVALID_STRUCTURED_OUTPUT"
    assert client.models.calls == 2
    assert isinstance(client.models.config, types.GenerateContentConfig)
    assert client.models.config.response_json_schema == ManagerOutline.model_json_schema()
    assert client.models.config.response_schema is None


@pytest.mark.parametrize(
    ("status", "body", "code", "transient"),
    [
        (401, {"message": "invalid key"}, "GEMINI_CREDENTIALS_INVALID", False),
        (404, {"message": "model missing"}, "GEMINI_MODEL_UNAVAILABLE", False),
        (429, {"message": "quota exhausted"}, "GEMINI_QUOTA_EXHAUSTED", True),
        (503, {"message": "unavailable"}, "GEMINI_UNAVAILABLE", True),
    ],
)
def test_provider_error_classification(
    status: int, body: dict[str, str], code: str, transient: bool
) -> None:
    classified = GeminiPlanningProvider._classify_api_error(errors.ClientError(status, body))
    assert classified.code == code
    assert classified.transient is transient


def test_role_routing_keeps_independent_accounts_and_a_shared_request_budget(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import uuid

    from daftar_api.planning import ProviderUsage
    from daftar_worker.chatgpt_provider import ChatGPTPlanningProvider
    from daftar_worker.provider import GeneratedArtifact
    from daftar_worker.provider_factory import RolePlanningProvider
    from test_worker import manager_fixture, plan_fixture

    manager, product = uuid.uuid4(), uuid.uuid4()
    configured = Settings(
        _env_file=None,
        planning_provider="chatgpt",
        planning_account_id=manager,
        planning_workspace_id=uuid.uuid4(),
        planning_model="manager-model",
        max_planning_calls_per_run=2,
    )
    policies = {
        "MANAGER": {
            "provider_id": "chatgpt_plan",
            "account_id": str(manager),
            "model": "manager-model",
        },
        "PRODUCT_MANAGER": {
            "provider_id": "chatgpt_plan",
            "account_id": str(product),
            "model": "product-model",
        },
    }
    calls: list[tuple[object, object, str]] = []
    authorized: list[str] = []

    def generate(self: ChatGPTPlanningProvider, prompt: str, schema: Any) -> Any:
        calls.append(
            (self.settings.planning_account_id, self.settings.planning_model, schema.__name__)
        )
        value = manager_fixture() if schema is ManagerOutline else plan_fixture()
        return GeneratedArtifact(value=value, usage=ProviderUsage())

    monkeypatch.setattr(ChatGPTPlanningProvider, "_generate", generate)
    provider = RolePlanningProvider(configured, policies, authorized.append)
    provider.start_run()
    outline = provider.create_manager_outline("fixture", prior_plan=None, revision_feedback=None)
    provider.create_product_plan("fixture", outline.value, prior_plan=None, revision_feedback=None)
    assert calls == [
        (manager, "manager-model", "ManagerOutline"),
        (product, "product-model", "ProductPlan"),
    ]
    assert authorized == ["MANAGER", "PRODUCT_MANAGER"]
    with pytest.raises(ProviderError) as raised:
        provider.create_manager_outline("fixture", prior_plan=None, revision_feedback=None)
    assert raised.value.code == "PLANNING_CALL_LIMIT_REACHED"
    assert len(calls) == 2
