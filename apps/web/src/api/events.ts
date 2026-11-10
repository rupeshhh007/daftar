import type { ConnectionStatus, EventEnvelope } from "../types";

const API_BASE = import.meta.env.VITE_API_URL || "/api/v1";

export interface EventStreamOptions {
  runId: string;
  initialSeq?: number;
  onEvent: (event: EventEnvelope) => void;
  onStatusChange: (status: ConnectionStatus) => void;
  onError?: (error: Error) => void;
}

// All domain event types defined by the contract
const KNOWN_EVENT_TYPES = [
  "run.created",
  "run.queued",
  "run.state_changed",
  "agent.started",
  "agent.status_changed",
  "agent.stopped",
  "plan.proposed",
  "approval.requested",
  "approval.resolved",
  "run.failed",
  "run.cancelled",
  "build.queued",
  "build.started",
  "build.ready",
  "build.failed",
  "build.cancelled",
  "task.updated",
  "verification.queued",
  "verification.started",
  "verification.completed",
  "verification.failed",
  "verification.cancelled",
  "autopilot.updated",
  "publication.updated",
] as const;

export class RunEventSubscriber {
  private runId: string;
  private lastSeq: number = 0;
  private eventSource: EventSource | null = null;
  private onEvent: (event: EventEnvelope) => void;
  private onStatusChange: (status: ConnectionStatus) => void;
  private onError?: (error: Error) => void;
  private reconnectAttempts: number = 0;
  private reconnectTimeout: number | null = null;
  private isDisposed: boolean = false;
  // Composite identity tracking: `${run_id}:${run_seq}`
  private seenEventKeys: Set<string> = new Set();

  constructor(options: EventStreamOptions) {
    this.runId = options.runId;
    this.lastSeq = options.initialSeq ?? 0;
    this.onEvent = options.onEvent;
    this.onStatusChange = options.onStatusChange;
    this.onError = options.onError;
  }

  public connect(): void {
    if (this.isDisposed) return;

    this.onStatusChange(this.reconnectAttempts > 0 ? "reconnecting" : "connecting");

    // Cursor-based reconnection using query param and Last-Event-ID capability
    const queryParams = new URLSearchParams();
    if (this.lastSeq > 0) {
      queryParams.set("after_seq", this.lastSeq.toString());
    }
    const queryString = queryParams.toString();
    const url = `${API_BASE}/runs/${this.runId}/events${queryString ? `?${queryString}` : ""}`;

    try {
      this.eventSource = new EventSource(url, { withCredentials: true });

      this.eventSource.onopen = () => {
        this.reconnectAttempts = 0;
        this.onStatusChange("connected");
      };

      // Handler for raw data
      const handleRawData = (dataStr: string) => {
        try {
          const envelope: EventEnvelope = JSON.parse(dataStr);
          const eventKey = `${envelope.run_id}:${envelope.run_seq}`;

          // Strict deduplication by composite run_id + run_seq
          if (this.seenEventKeys.has(eventKey)) {
            return;
          }

          this.seenEventKeys.add(eventKey);
          if (envelope.run_seq) {
            this.lastSeq = Math.max(this.lastSeq, envelope.run_seq);
          }

          this.onEvent(envelope);
        } catch (err) {
          console.warn("Failed to parse SSE event message:", err, dataStr);
        }
      };

      // Standard default message event listener
      this.eventSource.onmessage = (e) => {
        handleRawData(e.data);
      };

      // Register listeners for all named SSE event types
      for (const eventType of KNOWN_EVENT_TYPES) {
        this.eventSource.addEventListener(eventType, (e: MessageEvent) => {
          handleRawData(e.data);
        });
      }

      this.eventSource.onerror = (_e) => {
        if (this.isDisposed) return;
        this.onStatusChange("disconnected");
        this.eventSource?.close();
        this.eventSource = null;

        // Auto reconnect with exponential backoff
        this.scheduleReconnect();
      };
    } catch (err) {
      this.onStatusChange("disconnected");
      this.onError?.(err as Error);
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.isDisposed) return;
    this.reconnectAttempts++;
    const delay = Math.min(1000 * Math.pow(1.5, this.reconnectAttempts), 10000);

    if (this.reconnectTimeout) {
      window.clearTimeout(this.reconnectTimeout);
    }

    this.reconnectTimeout = window.setTimeout(() => {
      this.connect();
    }, delay);
  }

  public disconnect(): void {
    this.isDisposed = true;
    if (this.reconnectTimeout) {
      window.clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    this.onStatusChange("disconnected");
  }

  public getCursor(): number {
    return this.lastSeq;
  }
}
