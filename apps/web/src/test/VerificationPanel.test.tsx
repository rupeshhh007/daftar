import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VerificationPanel } from "../components/VerificationPanel";
import { verificationApi, type Verification, type VerificationStatus } from "../api/verificationClient";

const queued: Verification = { execution_backend: "vercel", id: "verification-1", build_id: "build-1", state: "QUEUED", phase: "Queued", patch_digest: "a".repeat(64), checks: [], error_code: null, error_message: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
const ready: VerificationStatus = { execution_backend: "vercel", configured: true, worker_online: true, latest: null, history: [] };
const onChange = vi.fn();

describe("Isolated checks", () => {
  beforeEach(() => {
    vi.restoreAllMocks(); onChange.mockClear();
    vi.spyOn(verificationApi, "status").mockResolvedValue(ready);
    vi.spyOn(verificationApi, "launch").mockResolvedValue(queued);
  });
  it("shows failed browser interactions without presenting them as verified work", async () => {
    vi.mocked(verificationApi.status).mockResolvedValue({ ...ready, latest: { ...queued, state: "FAILED", checks: [{
      label: "browser", command: ["node", "audit.mjs"], exit_code: 1, log: "", browser_results: [{
        id: "task:0:0", task_id: "task", criterion_index: 0, route: "/contact", selector: "a.email",
        role: "link", name: "Email", viewport: "Mobile", theme: "dark", kind: "keyboard",
        status: "FAILED", detail: "Element, accessible name or keyboard traversal did not match",
        forward_tabs: 0, reverse_tabs: 0, focus_outline: "", focus_shadow: "",
      }],
    }] } });
    render(<VerificationPanel buildId="build-1" owner={false} onChange={onChange} />);
    expect(await screen.findByText("Checks failed")).toBeVisible();
    expect(screen.getByRole("list", { name: "Browser interactions" })).toHaveTextContent("Email");
    fireEvent.click(screen.getByText("Email"));
    expect(screen.getByText("Element, accessible name or keyboard traversal did not match")).toBeVisible();
    expect(screen.getByText("/contact · a.email")).toBeVisible();
    expect(screen.queryByText("Verified")).not.toBeInTheDocument();
  });
  it("distinguishes a timed-out command from one that never started", async () => {
    vi.mocked(verificationApi.status).mockResolvedValue({ ...ready, latest: { ...queued, state: "FAILED", checks: [
      { label: "build", command: ["npm", "run", "build"], command_id: "command-1", exit_code: null, log: "" },
      { label: "browser", command: ["node", "audit.mjs"], command_id: null, exit_code: null, log: "" },
    ] } });
    render(<VerificationPanel buildId="build-1" owner={false} onChange={onChange} />);
    expect(await screen.findByText("Stopped")).toBeVisible();
    expect(screen.getByText("Not run")).toBeVisible();
  });
  it("requires explicit source-transfer consent before starting actual execution", async () => {
    render(<VerificationPanel buildId="build-1" owner onChange={onChange} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Run checks" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Run checks" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Vercel Sandbox");
    const buttons = screen.getAllByRole("button", { name: "Run checks" });
    expect(buttons[buttons.length - 1]).toBeDisabled();
    expect(verificationApi.launch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Allow source transfer and execution" }));
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(verificationApi.launch).toHaveBeenCalledWith("build-1", expect.any(String), "vercel"));
  });
  it("names and binds the local execution destination", async () => {
    vi.mocked(verificationApi.status).mockResolvedValue({ ...ready, execution_backend: "local_docker" });
    render(<VerificationPanel buildId="build-1" owner onChange={onChange} />);
    fireEvent.click(await screen.findByRole("button", { name: "Run checks" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Docker container on this Mac");
    fireEvent.click(screen.getByRole("checkbox", { name: "Allow source transfer and execution" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Run checks" }).at(-1)!);
    await waitFor(() => expect(verificationApi.launch).toHaveBeenCalledWith("build-1", expect.any(String), "local_docker"));
  });
  it("opens retained viewport evidence with bounded zoom and returns to the mission", async () => {
    vi.mocked(verificationApi.status).mockResolvedValue({ ...ready, latest: { ...queued, state: "PASSED", artifacts: [{ id: "image-1", label: "Mobile", width: 390, height: 2000 }] } });
    render(<VerificationPanel buildId="build-1" owner={false} onChange={onChange} />);
    fireEvent.click(await screen.findByRole("button", { name: "Open Mobile rendering" }));
    expect(screen.getByRole("dialog", { name: "Mobile rendering" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("125%");
    expect(screen.getByAltText("Mobile isolated rendering")).toHaveStyle({ width: "487.5px" });
    fireEvent.click(screen.getByRole("button", { name: "Close rendering" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("refreshes when the coordinator queues checks after the patch becomes ready", async () => {
    const { rerender } = render(<VerificationPanel buildId="build-1" owner={false} onChange={onChange} refreshToken="none" />);
    await screen.findByText("Ready");
    vi.mocked(verificationApi.status).mockResolvedValue({ ...ready, latest: queued });
    rerender(<VerificationPanel buildId="build-1" owner={false} onChange={onChange} refreshToken="verification-1:QUEUED" />);
    expect((await screen.findAllByText("Queued"))[0]).toBeVisible();
  });
  it("keeps offline workers disabled", async () => {
    vi.mocked(verificationApi.status).mockResolvedValue({ ...ready, worker_online: false });
    render(<VerificationPanel buildId="build-1" owner onChange={onChange} />);
    expect(await screen.findByText("Worker offline")).toBeVisible();
    expect(screen.getByRole("button", { name: "Run checks" })).toBeDisabled();
  });
  it("renders retained command evidence as text and keeps execution owner-only", async () => {
    const result: Verification = { ...queued, state: "FAILED", phase: "Stopped", checks: [{ label: "build", command: ["npm", "run", "build"], command_id: "cmd-1", exit_code: 1, log: '<img src=x onerror=alert(1)> build failed' }] };
    vi.mocked(verificationApi.status).mockResolvedValue({ ...ready, latest: result });
    render(<VerificationPanel buildId="build-1" owner={false} onChange={onChange} />);
    expect(await screen.findByText("Checks failed")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Run checks" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("build"));
    expect(screen.getByText(/<img src=x onerror=alert\(1\)> build failed/)).toBeVisible();
    expect(document.querySelector('img[src="x"]')).toBeNull();
    expect(screen.getByText("Exit 1")).toBeVisible();
  });
  it("cancels a queued attempt using the protected server endpoint", async () => {
    const cancelled = { ...queued, state: "CANCELLED" as const, phase: "Cancelled" };
    vi.mocked(verificationApi.status).mockResolvedValueOnce({ ...ready, latest: queued }).mockResolvedValue({ ...ready, latest: cancelled });
    const cancel = vi.spyOn(verificationApi, "cancel").mockResolvedValue(cancelled);
    render(<VerificationPanel buildId="build-1" owner onChange={onChange} />);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel checks" }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith(queued.id));
    expect(await screen.findByText("Cancelled")).toBeVisible();
  });
  it("rejects a historical response belonging to another patch", async () => {
    vi.mocked(verificationApi.status).mockResolvedValue({ ...ready, latest: { ...queued, build_id: "another-build" } });
    render(<VerificationPanel buildId="build-1" owner onChange={onChange} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("belongs to another patch");
    expect(onChange).not.toHaveBeenCalledWith(expect.objectContaining({ build_id: "another-build" }));
  });
});
