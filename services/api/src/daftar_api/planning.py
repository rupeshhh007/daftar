from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from daftar_api.domain import AgentRole

ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
LongText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5_000)]


class PlanningModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class ArchitectureComponent(PlanningModel):
    name: ShortText
    responsibility: LongText


class PlanningMilestone(PlanningModel):
    name: ShortText
    outcome: LongText


class ManagerExecutionPolicy(PlanningModel):
    max_engineering_tasks: int = Field(ge=1, le=8)
    max_parallel_engineers: int = Field(ge=1, le=2)
    rationale: ShortText


def approved_execution_policy(spec: dict[str, Any]) -> ManagerExecutionPolicy | None:
    manager = spec.get("manager")
    raw = manager.get("execution_policy") if isinstance(manager, dict) else None
    return ManagerExecutionPolicy.model_validate(raw) if raw is not None else None


class ManagerOutline(PlanningModel):
    execution_policy: ManagerExecutionPolicy | None = None
    problem_statement: LongText
    goals: list[ShortText] = Field(min_length=1, max_length=12)
    scope: list[ShortText] = Field(min_length=1, max_length=12)
    assumptions: list[ShortText] = Field(default_factory=list, max_length=12)
    constraints: list[ShortText] = Field(default_factory=list, max_length=12)
    architecture_overview: LongText
    components: list[ArchitectureComponent] = Field(min_length=1, max_length=16)
    dependencies: list[ShortText] = Field(default_factory=list, max_length=16)
    technical_risks: list[ShortText] = Field(default_factory=list, max_length=12)
    proposed_milestones: list[PlanningMilestone] = Field(min_length=1, max_length=12)
    open_questions: list[ShortText] = Field(default_factory=list, max_length=10)


class PlanTaskDraft(PlanningModel):
    ordinal: int = Field(ge=1, le=30)
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    description: LongText
    assignee_role: Literal[
        AgentRole.MANAGER,
        AgentRole.PRODUCT_MANAGER,
        AgentRole.ENGINEER,
        AgentRole.REVIEWER,
    ]
    acceptance_criteria: list[ShortText] = Field(min_length=1, max_length=12)
    dependencies: list[int] = Field(default_factory=list, max_length=12)
    priority: Literal["must", "should", "could"] = "must"


class ProductPlan(PlanningModel):
    summary: LongText
    functional_requirements: list[ShortText] = Field(min_length=1, max_length=20)
    nonfunctional_requirements: list[ShortText] = Field(default_factory=list, max_length=20)
    assumptions: list[ShortText] = Field(default_factory=list, max_length=12)
    open_questions: list[ShortText] = Field(default_factory=list, max_length=10)
    tasks: list[PlanTaskDraft] = Field(min_length=1, max_length=30)

    @model_validator(mode="after")
    def validate_task_graph(self) -> ProductPlan:
        ordinals = [task.ordinal for task in self.tasks]
        if ordinals != list(range(1, len(self.tasks) + 1)):
            raise ValueError("task ordinals must be unique, ordered, and contiguous from 1")
        for task in self.tasks:
            if len(set(task.dependencies)) != len(task.dependencies):
                raise ValueError(f"task {task.ordinal} contains duplicate dependencies")
            if any(dependency >= task.ordinal for dependency in task.dependencies):
                raise ValueError(
                    f"task {task.ordinal} dependencies must reference earlier task ordinals"
                )
        return self


class ProviderUsage(PlanningModel):
    prompt_tokens: int | None = Field(default=None, ge=0)
    output_tokens: int | None = Field(default=None, ge=0)
    total_tokens: int | None = Field(default=None, ge=0)


class PlanningArtifact(PlanningModel):
    schema_version: Literal["1"] = "1"
    manager: ManagerOutline
    product_plan: ProductPlan
    manager_usage: ProviderUsage = Field(default_factory=ProviderUsage)
    product_manager_usage: ProviderUsage = Field(default_factory=ProviderUsage)

    @model_validator(mode="after")
    def enforce_manager_budget(self) -> PlanningArtifact:
        policy = self.manager.execution_policy
        count = sum(task.assignee_role == AgentRole.ENGINEER for task in self.product_plan.tasks)
        if policy and count > policy.max_engineering_tasks:
            raise ValueError("The engineering plan exceeds the manager's agent budget")
        return self
