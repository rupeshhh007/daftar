import type { components } from "@daftar/contracts";

export type AgentRole = components["schemas"]["AgentRole"];
export type AgentStatus = components["schemas"]["AgentStatus"];
export type EventEnvelope = components["schemas"]["EventEnvelope"];
export type EventType = components["schemas"]["EventType"];
export type RunState = components["schemas"]["RunState"];
export type AgentResponse = components["schemas"]["AgentResponse"];
export type RunSnapshotResponse = components["schemas"]["RunSnapshotResponse"];
export type PlanResponse = components["schemas"]["PlanResponse"];
export type ApprovalResponse = components["schemas"]["ApprovalResponse"];

export type OfficeZone =
  | "PLANNING_HUB"
  | "PM_LAB"
  | "ENGINEERING_PIT"
  | "REVIEW_CORNER"
  | "APPROVAL_ZONE"
  | "LOUNGE_AREA";

export interface ZoneDefinition {
  id: OfficeZone;
  name: string;
  description: string;
  bounds: { x: number; y: number; width: number; height: number };
  accentColor: string;
}

export interface AgentVisualState {
  id: string;
  projectId: string;
  role: AgentRole;
  displayName: string;
  status: AgentStatus;
  enabled: boolean;
  activeRunId: string | null;
  currentActivity: string | null;
  providerId?: string | null;
  model?: string | null;
  lastEvent: EventEnvelope | null;
  targetPosition: { x: number; y: number };
  currentPosition: { x: number; y: number };
  facing: "down" | "up" | "left" | "right";
  isMoving: boolean;
  bubbleText: string | null;
  bubbleType: "working" | "waiting" | "error" | "info" | null;
  stationName: string;
}

export type AgentVisualStateMap = Record<string, AgentVisualState>;

export interface CameraState {
  x: number;
  y: number;
  scale: number;
  sceneWidth: number;
  sceneHeight: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface OfficeCanvasHandle {
  zoomBy: (factor: number) => void;
  setCameraPosition: (worldX: number, worldY: number) => void;
  resetCamera: () => void;
  focusOnAgent: (agentId: string) => void;
  getCameraState: () => CameraState | null;
}

export interface OfficeCanvasProps {
  agents: AgentVisualStateMap;
  selectedAgentId?: string | null;
  onSelectAgent?: (agentId: string) => void;
  reducedMotion?: boolean;
  showOverlays?: boolean;
  isApprovalPending?: boolean;
  className?: string;
  onCameraReset?: () => void;
  onCameraChange?: (camera: CameraState) => void;
  onAgentPositionsChange?: (positions: Record<string, { x: number; y: number }>) => void;
}
