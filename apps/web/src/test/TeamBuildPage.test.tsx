import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { TeamBuildPage } from "../pages/TeamBuildPage";
import { verificationApi } from "../api/verificationClient";
import { teamBuildApi, type TeamBuild } from "../api/teamBuildClient";
import { runtimeApi } from "../api/runtimeClient";
import { api } from "../api/client";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";

const account = vi.hoisted(() => ({ role: "owner" }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ enabled: true, workspace: { id: "workspace", role: account.role } }) }));
const snapshot = { ...FIXTURE_RUN_SNAPSHOT, run: { ...FIXTURE_RUN_SNAPSHOT.run, state: "PLAN_APPROVED" as const } };
const planId = snapshot.current_plan!.id;
const attempt: TeamBuild = { id: "build-1", project_id: snapshot.run.project_id, plan_id: planId, state: "REVIEW", repository_name: "owner/portfolio", base_commit: "a".repeat(40), summary: "Proposed responsive chart fix", changes: [{ path: "src/chart.tsx", before: "old\n", after: "<img src=x onerror=alert(1)>\n" }], patch: 'diff --git a/src/chart.tsx b/src/chart.tsx\n--- a/src/chart.tsx\n+++ b/src/chart.tsx\n@@ -1 +1 @@\n-old\n+<img src=x onerror=alert(1)>\n', error_code: null, error_message: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), tests: "not_run", published: false };
const query = `?mission=${snapshot.run.id}&plan=${planId}`;

function open(id = "") {
  render(<MemoryRouter initialEntries={[`/app/build${id ? `/${id}` : ""}${query}`]}><Routes><Route path="/app/build" element={<TeamBuildPage />} /><Route path="/app/build/:sessionId" element={<TeamBuildPage />} /></Routes></MemoryRouter>);
}

describe("Team Build", () => {
  beforeEach(() => {
    vi.restoreAllMocks(); account.role = "owner";
    vi.spyOn(verificationApi, "status").mockResolvedValue({ execution_backend: "vercel", configured: false, worker_online: false, latest: null, history: [] });
    vi.spyOn(api, "getRun").mockResolvedValue(snapshot);
    vi.spyOn(teamBuildApi, "capability").mockResolvedValue({ configured: true, worker_online: true, model: "account-model", execution_available: false });
    vi.spyOn(teamBuildApi, "list").mockResolvedValue({ items: [] });
    vi.spyOn(teamBuildApi, "get").mockResolvedValue(attempt);
  });

  it("starts actual generation from the approved plan without using the local runner", async () => {
    const local = vi.spyOn(runtimeApi, "ensureSession");
    const create = vi.spyOn(teamBuildApi, "create").mockResolvedValue(attempt);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Generate changes" }));
    expect(await screen.findByText("Proposed responsive chart fix")).toBeVisible();
    expect(create).toHaveBeenCalledWith(snapshot.run.project_id, planId, expect.any(String), "chatgpt_plan");
    expect(local).not.toHaveBeenCalled();
    expect(screen.getByText("Tests: not run")).toBeVisible();
    expect(screen.getByText("Repository: unchanged")).toBeVisible();
    expect(screen.getByRole("button", { name: "Download patch" })).toBeVisible();
  });

  it("returns to the existing approved-plan attempt without launching another generation", async () => {
    vi.mocked(teamBuildApi.list).mockResolvedValue({ items: [attempt] });
    const create = vi.spyOn(teamBuildApi, "create");
    open();
    expect(await screen.findByText("Proposed responsive chart fix")).toBeVisible();
    expect(create).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Generate changes" })).not.toBeInTheDocument();
  });

  it("shows the current result in the attempt picker when history is older", async () => {
    vi.mocked(teamBuildApi.list).mockResolvedValue({ items: [{ ...attempt, state: "GENERATING" }] });
    open(attempt.id);
    expect(await screen.findByRole("combobox", { name: "Build attempt" })).toHaveTextContent("Review changes");
  });
  it("returns a failed attempt to its mission recovery controls without regenerating", async () => {
    vi.mocked(teamBuildApi.get).mockResolvedValue({ ...attempt, state: "FAILED", summary: null,
      changes: [], patch: "", error_code: "CODEX_RESPONSE_FAILED", error_message: "Generation did not complete" });
    const create = vi.spyOn(teamBuildApi, "create");
    open(attempt.id);
    expect(await screen.findByRole("alert")).toHaveTextContent("Generation did not complete");
    expect(screen.getByRole("link", { name: "Recover mission" })).toHaveAttribute("href",
      `/app/projects/${snapshot.run.project_id}/missions/${snapshot.run.id}`);
    expect(create).not.toHaveBeenCalled();
  });

  it("names the actual destination before creating another attempt", async () => {
    vi.mocked(teamBuildApi.capability).mockResolvedValue({ configured: true, worker_online: true, model: "account-model", provider_id: "codex_chatgpt_plan", execution_available: false });
    const create = vi.spyOn(teamBuildApi, "create");
    open(attempt.id);
    expect(await screen.findByRole("button", { name: "New attempt with OpenAI (Codex with ChatGPT)" })).toBeEnabled();
    expect(create).not.toHaveBeenCalled();
  });

  it("keeps historical patches reviewable after the mission plan changes", async () => {
    vi.mocked(api.getRun).mockResolvedValue({ ...snapshot, run: { ...snapshot.run, state: "AWAITING_APPROVAL" }, current_plan: { ...snapshot.current_plan!, id: "new-plan" } });
    open(attempt.id);
    expect(await screen.findByText("Proposed responsive chart fix")).toBeVisible();
    expect(screen.getByRole("button", { name: "Download patch" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "New attempt" })).not.toBeInTheDocument();
  });

  it("automatically reconnects after a temporary network failure", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(api.getRun).mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue(snapshot);
      await act(async () => { open(); await Promise.resolve(); });
      expect(screen.getByRole("alert")).toHaveTextContent("Failed to fetch");
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(screen.getByRole("button", { name: "Generate changes" })).toBeEnabled();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });

  it("shows offline status and prevents unsupported starts", async () => {
    vi.mocked(teamBuildApi.capability).mockResolvedValue({ configured: true, worker_online: false, model: "account-model", execution_available: false });
    open();
    expect(await screen.findByText("Changes worker offline.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Generate changes" })).toBeDisabled();
  });

  it("keeps generation controls owner-only", async () => {
    account.role = "member"; open();
    expect(await screen.findByText("A workspace owner can start an attempt.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Generate changes" })).not.toBeInTheDocument();
  });

  it("renders generated code as text without executing markup", async () => {
    open(attempt.id);
    expect(await screen.findByText("Proposed responsive chart fix")).toBeVisible();
    expect(screen.getAllByText(/<img src=x onerror=alert\(1\)>/).length).toBeGreaterThan(0);
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });

  it("cancels a pending generation and retains truthful test state", async () => {
    vi.mocked(teamBuildApi.get).mockResolvedValue({ ...attempt, state: "QUEUED", changes: [], patch: "", summary: null });
    const cancel = vi.spyOn(teamBuildApi, "cancel").mockResolvedValue({ ...attempt, state: "CANCELLED", changes: [], patch: "", summary: null });
    open(attempt.id);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith(attempt.id));
    expect(await screen.findByText("Cancelled")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Download patch" })).not.toBeInTheDocument();
  });
});
