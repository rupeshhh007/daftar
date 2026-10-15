import type { components } from "@daftar/contracts";

export type ProjectResponse = components["schemas"]["ProjectResponse"];
export type ProjectCreate = components["schemas"]["ProjectCreate"];
export type ProjectListResponse = components["schemas"]["ProjectListResponse"];
export type ProjectDetailResponse = components["schemas"]["ProjectDetailResponse"];

export type AgentResponse = components["schemas"]["AgentResponse"];
export type AgentRosterResponse = components["schemas"]["AgentRosterResponse"];
export type AgentRole = components["schemas"]["AgentRole"];
export type AgentStatus = components["schemas"]["AgentStatus"];

export type RunResponse = components["schemas"]["RunResponse"];
export type RunListResponse = components["schemas"]["RunListResponse"];
export type RunCreate = components["schemas"]["RunCreate"];
export type RunState = components["schemas"]["RunState"];
export type RunSnapshotResponse = components["schemas"]["RunSnapshotResponse"];

export type PlanResponse = components["schemas"]["PlanResponse"];
export type PlanTaskResponse = components["schemas"]["PlanTaskResponse"];
export type PlanHistoryResponse = components["schemas"]["PlanHistoryResponse"];

export type ApprovalResponse = components["schemas"]["ApprovalResponse"];
export type ApprovalDecision = components["schemas"]["ApprovalDecision"];
export type ApprovalDecisionRequest = components["schemas"]["ApprovalDecisionRequest"];
export type ApprovalState = components["schemas"]["ApprovalState"];

export type EventEnvelope = components["schemas"]["EventEnvelope"];
export type EventPayload = components["schemas"]["EventPayload"];
export type EventType = components["schemas"]["EventType"];

export type HealthResponse = components["schemas"]["HealthResponse"];
export type ErrorEnvelope = components["schemas"]["ErrorEnvelope"];

export type ConnectionStatus =
  | "connected"
  | "connecting"
  | "reconnecting"
  | "disconnected"
  | "preview_mode";

export type {
  CapabilityItem,
  RuntimeCapabilitiesResponse,
  ConnectionStatusResponse,
  RuntimeAccountResponse,
  ModelChoice,
  ModelListResponse,
  ConversationResponse,
  ConversationDetailResponse,
  ConversationCreate,
  ConversationRename,
  ChatMessageResponse,
  ChatAcceptedResponse,
  RepositoryResponse,
  RepositoryCreate,
  CodingSessionResponse,
  CodingSessionCreate,
  ToolApprovalResponse,
  ToolApprovalDecision,
  UsageListResponse,
  UsageRecordResponse,
  ChatStreamEvent,
  CodingStreamEvent,
} from "../api/runtimeClient";
