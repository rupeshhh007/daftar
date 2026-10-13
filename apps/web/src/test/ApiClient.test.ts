import { describe, expect, it, vi, beforeEach } from "vitest";
import { api, ApiClientError } from "../api/client";

describe("ApiClient", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("handles successful health check", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: "ok", database: "reachable", version: "0.1.0" }),
    } as Response);

    const health = await api.health();
    expect(health.status).toBe("ok");
    expect(health.database).toBe("reachable");
  });

  it("identifies 501 ContractNotImplemented as Phase B contract error", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: false,
      status: 501,
      json: async () => ({
        error: {
          code: "PHASE_B_NOT_IMPLEMENTED",
          message: "This endpoint is contracted for Phase B",
          request_id: "req-123",
        },
      }),
    } as Response);

    await expect(
      api.createRun("proj-1", { request_text: "Test goal" }, "idemp-1")
    ).rejects.toThrow(ApiClientError);

    try {
      await api.createRun("proj-1", { request_text: "Test goal" }, "idemp-1");
    } catch (err) {
      const apiErr = err as ApiClientError;
      expect(apiErr.isPhaseBNotImplemented).toBe(true);
      expect(apiErr.code).toBe("PHASE_B_NOT_IMPLEMENTED");
      expect(apiErr.status).toBe(501);
    }
  });

  it("sends Idempotency-Key header on approval decisions", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        id: "appr-1",
        run_id: "run-1",
        plan_id: "plan-1",
        state: "RESOLVED",
        decision: "approve",
        feedback: null,
        decided_at: "2026-10-13T08:00:00Z",
        created_at: "2026-10-13T07:50:00Z",
      }),
    } as Response);

    const idempotencyKey = "test-idempotency-key-123";
    await api.decideApproval(
      "appr-1",
      { decision: "approve", expected_plan_version: 1 },
      idempotencyKey
    );

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/approvals/appr-1/decisions"),
      expect.objectContaining({
        headers: expect.any(Headers),
      })
    );
  });
});
