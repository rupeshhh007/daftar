"""Explicit provider selection. There is no automatic model or billing fallback."""

import uuid
from collections.abc import Callable

from daftar_api.config import Settings
from daftar_api.planning import ManagerOutline, ProductPlan
from daftar_api.provider_accounts import ProviderChoice
from pydantic import BaseModel

from daftar_worker.chatgpt_provider import ChatGPTPlanningProvider
from daftar_worker.codex_provider import CodexSourceProvider
from daftar_worker.provider import (
    GeminiPlanningProvider,
    GeneratedArtifact,
    PlanningProvider,
    ProviderError,
    StructuredPlanningPrompts,
)
from daftar_worker.subscription_cli import SubscriptionCLIProvider


class AuthorizedProvider(StructuredPlanningPrompts):
    def __init__(
        self,
        inner: ChatGPTPlanningProvider | SubscriptionCLIProvider,
        authorize: Callable[[], None],
    ) -> None:
        self.inner, self.authorize, self.name = inner, authorize, inner.name

    def start_run(self) -> None:
        self.inner.start_run()

    def _generate[ArtifactT: BaseModel](
        self, prompt: str, schema: type[ArtifactT]
    ) -> GeneratedArtifact[ArtifactT]:
        self.authorize()
        return self.inner._generate(prompt, schema)


def subscription_provider(
    settings: Settings,
    *,
    cancelled: Callable[[], bool] | None = None,
    policy: dict[str, str] | None = None,
    authorize: Callable[[], None] | None = None,
    timeout_seconds: float = 600,
) -> ChatGPTPlanningProvider | SubscriptionCLIProvider | AuthorizedProvider:
    codex = policy is not None and policy.get("provider_id") == "codex_chatgpt_plan"
    if policy is not None:
        selected = ProviderChoice.model_validate(policy)
        values = settings.model_dump()
        values.update(
            planning_provider="chatgpt"
            if selected.provider_id in {"chatgpt_plan", "codex_chatgpt_plan"}
            else selected.provider_id,
            planning_account_id=uuid.UUID(str(selected.account_id)),
            planning_model=selected.model,
        )
        settings = Settings(_env_file=None, **values)
    if settings.planning_provider == "chatgpt":
        chatgpt = (CodexSourceProvider if codex else ChatGPTPlanningProvider)(
            settings,
            cancelled=cancelled,
            max_response_bytes=16_777_216,
            timeout_seconds=timeout_seconds,
        )
        return AuthorizedProvider(chatgpt, authorize) if authorize else chatgpt
    if settings.planning_provider == "gemini_subscription":
        raise ProviderError("PROVIDER_DEFERRED", "Google integration is deferred", transient=False)
    if settings.planning_provider == "claude_subscription":
        assert settings.planning_account_id is not None and settings.planning_model is not None
        native = SubscriptionCLIProvider(
            settings,
            provider=settings.planning_provider,
            account_id=settings.planning_account_id,
            model=settings.planning_model,
            cancelled=cancelled,
        )
        return AuthorizedProvider(native, authorize) if authorize else native
    raise ProviderError(
        "SUBSCRIPTION_REQUIRED", "Choose an authorized subscription", transient=False
    )


def planning_provider(settings: Settings) -> PlanningProvider:
    if settings.planning_provider == "gemini":
        return GeminiPlanningProvider(settings)
    return subscription_provider(settings)


class RolePlanningProvider:
    """Two real planning agents with independent pinned accounts and one shared call budget."""

    name = "role_routed_subscriptions"

    def __init__(
        self,
        settings: Settings,
        policies: dict[str, dict[str, str]],
        authorize: Callable[[str], None],
    ) -> None:
        self.settings = settings
        self.manager = subscription_provider(
            settings, policy=policies["MANAGER"], authorize=lambda: authorize("MANAGER")
        )
        self.product = subscription_provider(
            settings,
            policy=policies["PRODUCT_MANAGER"],
            authorize=lambda: authorize("PRODUCT_MANAGER"),
        )
        self.calls = 0

    def start_run(self) -> None:
        self.calls = 0
        self.manager.start_run()
        self.product.start_run()

    def _budget(self) -> None:
        if self.calls >= self.settings.max_planning_calls_per_run:
            raise ProviderError(
                "PLANNING_CALL_LIMIT_REACHED", "Planning reached its request limit", transient=False
            )
        self.calls += 1

    def create_manager_outline(
        self, mission: str, *, prior_plan: ProductPlan | None, revision_feedback: str | None
    ) -> GeneratedArtifact[ManagerOutline]:
        self._budget()
        return self.manager.create_manager_outline(
            mission, prior_plan=prior_plan, revision_feedback=revision_feedback
        )

    def create_product_plan(
        self,
        mission: str,
        manager_outline: ManagerOutline,
        *,
        prior_plan: ProductPlan | None,
        revision_feedback: str | None,
    ) -> GeneratedArtifact[ProductPlan]:
        self._budget()
        return self.product.create_product_plan(
            mission, manager_outline, prior_plan=prior_plan, revision_feedback=revision_feedback
        )
