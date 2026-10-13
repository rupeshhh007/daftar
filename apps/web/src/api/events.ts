import type { ConnectionStatus, EventEnvelope } from "../types";

const API_BASE = import.meta.env.VITE_API_URL || "/api/v1";

export interface EventStreamOptions {
  runId: string;
  initialSeq?: number;
  onEvent: (event: EventEnvelope) => void;
  onStatusChange: (status: ConnectionStatus) => void;
  onError?: (error: Error) => void;
}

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
  private seenSequences: Set<number> = new Set();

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

    const url = `${API_BASE}/runs/${this.runId}/events`;

    try {
      this.eventSource = new EventSource(url, { withCredentials: false });

      this.eventSource.onopen = () => {
        this.reconnectAttempts = 0;
        this.onStatusChange("connected");
      };

      this.eventSource.onmessage = (e) => {
        try {
          const envelope: EventEnvelope = JSON.parse(e.data);

          // Deduplication by sequence
          if (envelope.run_seq && this.seenSequences.has(envelope.run_seq)) {
            return;
          }
          if (envelope.run_seq) {
            this.seenSequences.add(envelope.run_seq);
            this.lastSeq = Math.max(this.lastSeq, envelope.run_seq);
          }

          this.onEvent(envelope);
        } catch (err) {
          console.warn("Failed to parse SSE event message:", err, e.data);
        }
      };

      this.eventSource.onerror = () => {
        if (this.isDisposed) return;
        this.onStatusChange("disconnected");
        this.eventSource?.close();
        this.eventSource = null;

        // Auto reconnect with backoff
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
}
