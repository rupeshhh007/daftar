from __future__ import annotations

import uuid
from typing import Any

from daftar_api.config import Settings
from daftar_api.domain import ApprovalDecision
from daftar_api.planning import ManagerOutline, ProductPlan
from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.postgres import PostgresSaver
from langgraph.types import Command

from daftar_worker.graph import build_planning_graph
from daftar_worker.provider import GeneratedArtifact, PlanningProvider
from daftar_worker.worker import checkpoint_database_url


class _TerminalOnlyProvider(PlanningProvider):
    name = "terminal-checkpoint-only"

    def start_run(self) -> None:
        return None

    def create_manager_outline(
        self,
        mission: str,
        *,
        prior_plan: ProductPlan | None,
        revision_feedback: str | None,
    ) -> GeneratedArtifact[ManagerOutline]:
        del mission, prior_plan, revision_feedback
        raise RuntimeError("Terminal checkpoint reconciliation cannot invoke a provider")

    def create_product_plan(
        self,
        mission: str,
        manager_outline: ManagerOutline,
        *,
        prior_plan: ProductPlan | None,
        revision_feedback: str | None,
    ) -> GeneratedArtifact[ProductPlan]:
        del mission, manager_outline, prior_plan, revision_feedback
        raise RuntimeError("Terminal checkpoint reconciliation cannot invoke a provider")


def finalize_terminal_checkpoint(
    run_id: uuid.UUID,
    decision: ApprovalDecision,
    expected_plan_version: int,
    settings: Settings,
) -> bool:
    """Finish a terminal graph interrupt after the authoritative domain commit.

    The operation is deliberately idempotent and separate from the domain transaction. A missing
    checkpoint is valid for data created before LangGraph was enabled.
    """
    if decision == ApprovalDecision.REQUEST_CHANGES:
        return False
    config: RunnableConfig = {"configurable": {"thread_id": str(run_id)}}
    with PostgresSaver.from_conn_string(
        checkpoint_database_url(settings.database_url)
    ) as checkpointer:
        graph = build_planning_graph(_TerminalOnlyProvider(), checkpointer)
        snapshot = graph.get_state(config)
        if not snapshot.values or not snapshot.next:
            return True
        if (
            snapshot.next != ("approval_interrupt",)
            or snapshot.values.get("plan_version") != expected_plan_version
        ):
            return False
        command: Command[Any] = Command(resume={"decision": decision.value, "feedback": None})
        graph.invoke(command, config)
        return not graph.get_state(config).next
