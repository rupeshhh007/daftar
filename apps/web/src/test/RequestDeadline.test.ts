import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { teamRequest } from "../api/teamClient";
import { withRequestDeadline } from "../api/requestDeadline";

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
describe.each([
  ["project API", () => api.health()],
  ["team API", () => teamRequest("/fixture")],
] as const)("%s request deadlines", (_name, request) => {
  it.each(["connection", "body"])("releases a hung %s without replaying the request", async part => {
    vi.useFakeTimers();
    const never = new Promise<Response>(() => {});
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(() => part === "connection" ? never : Promise.resolve({ ok: true, status: 200, json: () => new Promise(() => {}) } as Response));
    const result = expect(request()).rejects.toThrow("Refresh the current state before retrying");
    await vi.advanceTimersByTimeAsync(30_000);
    await result;
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
it("honors caller cancellation before making a request", async () => {
  const controller = new AbortController(); controller.abort();
  const perform = vi.fn();
  await expect(withRequestDeadline(perform, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(perform).not.toHaveBeenCalled();
});
