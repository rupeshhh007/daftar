import type {
  AgentResponse,
  EventEnvelope,
  PlanResponse,
  ProjectResponse,
  RunSnapshotResponse,
} from "../types";

export const FIXTURE_PROJECT: ProjectResponse = {
  id: "10000000-0000-4000-8000-000000000001",
  workspace_id: "00000000-0000-0000-0000-000000000001",
  name: "Habit Tracker",
  description: "Plan an accessible habit tracking product with auth and streak analytics.",
  created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  updated_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
};

export const FIXTURE_PROJECTS: ProjectResponse[] = [
  FIXTURE_PROJECT,
  {
    id: "10000000-0000-4000-8000-000000000002",
    workspace_id: "00000000-0000-0000-0000-000000000001",
    name: "JanSetu 2.0",
    description: "AI powered scheme recommender with document analysis and multilingual query support.",
    created_at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "10000000-0000-4000-8000-000000000003",
    workspace_id: "00000000-0000-0000-0000-000000000001",
    name: "CrisisOS",
    description: "Real-time disaster response platform with interruptible AI agents and emergency dispatch.",
    created_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "10000000-0000-4000-8000-000000000004",
    workspace_id: "00000000-0000-0000-0000-000000000001",
    name: "Wordle Arena",
    description: "Multiplayer word game platform with WebSocket game rooms and competitive rating.",
    created_at: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "10000000-0000-4000-8000-000000000005",
    workspace_id: "00000000-0000-0000-0000-000000000001",
    name: "Video Game Studios DB",
    description: "Full stack database application with detailed game metadata, relations, and asset catalogs.",
    created_at: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
  },
];

export interface FixtureProjectMeta {
  status: "active" | "planning" | "completed" | "on_hold";
  label: string;
  roles: Array<"MANAGER" | "PRODUCT_MANAGER" | "ENGINEER" | "REVIEWER">;
}

export const FIXTURE_PROJECT_METADATA: Record<string, FixtureProjectMeta> = {
  "10000000-0000-4000-8000-000000000001": {
    status: "active",
    label: "Active",
    roles: ["MANAGER", "PRODUCT_MANAGER", "ENGINEER", "REVIEWER"],
  },
  "10000000-0000-4000-8000-000000000002": {
    status: "planning",
    label: "Planning",
    roles: ["MANAGER", "PRODUCT_MANAGER", "ENGINEER"],
  },
  "10000000-0000-4000-8000-000000000003": {
    status: "on_hold",
    label: "On Hold",
    roles: ["MANAGER", "PRODUCT_MANAGER", "ENGINEER", "REVIEWER"],
  },
  "10000000-0000-4000-8000-000000000004": {
    status: "completed",
    label: "Completed",
    roles: ["ENGINEER", "REVIEWER"],
  },
  "10000000-0000-4000-8000-000000000005": {
    status: "active",
    label: "Active",
    roles: ["MANAGER", "PRODUCT_MANAGER", "ENGINEER"],
  },
};

export const FIXTURE_AGENTS: AgentResponse[] = [
  {
    id: "30000000-0000-4000-8000-000000000001",
    project_id: FIXTURE_PROJECT.id,
    role: "MANAGER",
    display_name: "Manager",
    persona_version: "v1",
    enabled: true,
    status: "ACTIVE",
    active_run_id: "20000000-0000-4000-8000-000000000001",
    created_at: "2026-10-13T07:30:00Z",
  },
  {
    id: "30000000-0000-4000-8000-000000000002",
    project_id: FIXTURE_PROJECT.id,
    role: "PRODUCT_MANAGER",
    display_name: "Product Manager",
    persona_version: "v1",
    enabled: true,
    status: "ACTIVE",
    active_run_id: "20000000-0000-4000-8000-000000000001",
    created_at: "2026-10-13T07:30:00Z",
  },
  {
    id: "30000000-0000-4000-8000-000000000003",
    project_id: FIXTURE_PROJECT.id,
    role: "ENGINEER",
    display_name: "Engineer",
    persona_version: "v1",
    enabled: false,
    status: "NOT_ACTIVATED",
    active_run_id: null,
    created_at: "2026-10-13T07:30:00Z",
  },
  {
    id: "30000000-0000-4000-8000-000000000004",
    project_id: FIXTURE_PROJECT.id,
    role: "REVIEWER",
    display_name: "Reviewer",
    persona_version: "v1",
    enabled: false,
    status: "NOT_ACTIVATED",
    active_run_id: null,
    created_at: "2026-10-13T07:30:00Z",
  },
];

export const FIXTURE_PLAN: PlanResponse = {
  id: "50000000-0000-4000-8000-000000000001",
  run_id: "20000000-0000-4000-8000-000000000001",
  version: 1,
  summary:
    "Architectural and product implementation plan for an accessible habit tracking service with local SQLite caching and secure auth.",
  structured_spec: {
    target_audience: "Software developers and productivity enthusiasts",
    architecture: "React frontend with Tailwind, FastAPI backend, PostgreSQL persistence",
    offline_support: true,
    security_requirements: ["JWT bearer tokens", "Row level encryption for habits"],
  },
  tasks: [
    {
      id: "60000000-0000-4000-8000-000000000001",
      plan_id: "50000000-0000-4000-8000-000000000001",
      ordinal: 1,
      title: "Design PostgreSQL schema for user habits & completions",
      description:
        "Draft relational tables with foreign key constraints, indexes on user_id, and streak calculation views.",
      assignee_role: "PRODUCT_MANAGER",
      acceptance_criteria: [
        "Include habits, completions, and user_preferences tables",
        "Unique constraint on (habit_id, completed_date)",
        "Alembic migration test coverage",
      ],
    },
    {
      id: "60000000-0000-4000-8000-000000000002",
      plan_id: "50000000-0000-4000-8000-000000000001",
      ordinal: 2,
      title: "Define REST & SSE endpoints for habit streak tracking",
      description:
        "Implement CRUD operations for habits, plus daily check-in toggle and live SSE notification stream.",
      assignee_role: "ENGINEER",
      acceptance_criteria: [
        "Idempotent check-in endpoint with date parameter",
        "Streak calculation utility with timezone awareness",
        "OpenAPI schema generation verified",
      ],
    },
    {
      id: "60000000-0000-4000-8000-000000000003",
      plan_id: "50000000-0000-4000-8000-000000000001",
      ordinal: 3,
      title: "Accessible habit grid and streak calendar UI",
      description:
        "Develop high-contrast accessible calendar heatmap with keyboard arrow navigation and screen reader labels.",
      assignee_role: "ENGINEER",
      acceptance_criteria: [
        "Meets WCAG 2.1 AA color contrast",
        "Keyboard navigable with arrow keys",
        "Reduced motion respects prefers-reduced-motion",
      ],
    },
  ],
  created_at: "2026-10-13T07:45:00Z",
};

export const FIXTURE_RUN_SNAPSHOT: RunSnapshotResponse = {
  run: {
    id: "20000000-0000-4000-8000-000000000001",
    project_id: FIXTURE_PROJECT.id,
    title: "Habit Tracker MVP Planning",
    request_text: "Build a habit tracker with accounts, offline sync, and accessible streak views",
    state: "AWAITING_APPROVAL",
    next_seq: 14,
    error_code: null,
    created_at: "2026-10-13T07:35:00Z",
    updated_at: "2026-10-13T07:46:00Z",
  },
  current_plan: FIXTURE_PLAN,
  pending_approval: {
    id: "70000000-0000-4000-8000-000000000001",
    run_id: "20000000-0000-4000-8000-000000000001",
    plan_id: FIXTURE_PLAN.id,
    state: "PENDING",
    decision: null,
    feedback: null,
    decided_at: null,
    created_at: "2026-10-13T07:45:00Z",
  },
};

export const FIXTURE_EVENTS: EventEnvelope[] = [
  {
    schema_version: "1",
    event_id: "40000000-0000-4000-8000-000000000001",
    run_id: FIXTURE_RUN_SNAPSHOT.run.id,
    run_seq: 1,
    type: "run.created",
    agent_id: null,
    occurred_at: "2026-10-13T07:35:00Z",
    payload: { state: "CREATED", message: "Mission submitted" },
  },
  {
    schema_version: "1",
    event_id: "40000000-0000-4000-8000-000000000002",
    run_id: FIXTURE_RUN_SNAPSHOT.run.id,
    run_seq: 2,
    type: "run.queued",
    agent_id: null,
    occurred_at: "2026-10-13T07:35:05Z",
    payload: { state: "QUEUED", message: "Planning job enqueued" },
  },
  {
    schema_version: "1",
    event_id: "40000000-0000-4000-8000-000000000003",
    run_id: FIXTURE_RUN_SNAPSHOT.run.id,
    run_seq: 3,
    type: "agent.started",
    agent_id: FIXTURE_AGENTS[0].id,
    occurred_at: "2026-10-13T07:35:10Z",
    payload: { role: "MANAGER", activity: "outlining" },
  },
  {
    schema_version: "1",
    event_id: "40000000-0000-4000-8000-000000000004",
    run_id: FIXTURE_RUN_SNAPSHOT.run.id,
    run_seq: 4,
    type: "agent.started",
    agent_id: FIXTURE_AGENTS[1].id,
    occurred_at: "2026-10-13T07:38:00Z",
    payload: { role: "PRODUCT_MANAGER", activity: "drafting_tasks" },
  },
  {
    schema_version: "1",
    event_id: "40000000-0000-4000-8000-000000000005",
    run_id: FIXTURE_RUN_SNAPSHOT.run.id,
    run_seq: 5,
    type: "plan.proposed",
    agent_id: FIXTURE_AGENTS[1].id,
    occurred_at: "2026-10-13T07:44:00Z",
    payload: { plan_id: FIXTURE_PLAN.id, plan_version: 1 },
  },
  {
    schema_version: "1",
    event_id: "40000000-0000-4000-8000-000000000006",
    run_id: FIXTURE_RUN_SNAPSHOT.run.id,
    run_seq: 6,
    type: "approval.requested",
    agent_id: null,
    occurred_at: "2026-10-13T07:45:00Z",
    payload: {
      approval_id: FIXTURE_RUN_SNAPSHOT.pending_approval!.id,
      plan_id: FIXTURE_PLAN.id,
    },
  },
];
