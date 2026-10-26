import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { BuildPage } from "../pages/BuildPage";
import { runtimeApi } from "../api/runtimeClient";
import type {
  RepositoryResponse,
  CodingSessionResponse,
  ToolApprovalResponse,
} from "../types";

describe("BuildPage Component & Workflow", () => {
  const mockRepoUnapproved: RepositoryResponse = {
    id: "repo-unapproved-1",
    canonical_path: "/Users/rupesh/code/daftar",
    display_name: "daftar",
    current_branch: "main",
    dirty: false,
    write_approved: false,
    created_at: new Date().toISOString(),
  };

  const mockRepoApproved: RepositoryResponse = {
    id: "repo-approved-2",
    canonical_path: "/Users/rupesh/code/daftar-prod",
    display_name: "daftar-prod",
    current_branch: "main",
    dirty: false,
    write_approved: true,
    created_at: new Date().toISOString(),
  };

  const mockSession: CodingSessionResponse = {
    id: "session-001",
    repository_id: "repo-approved-2",
    task: "Add a health-check endpoint with tests",
    model: "gpt-4o",
    provider_id: "codex",
    provider_version: null,
    max_duration_seconds: 7200,
    mode: "workspace_write",
    state: "WAITING_FOR_APPROVAL",
    started_at: new Date().toISOString(),
    completed_at: null,
    error_code: null,
    final_message: null,
    diff_text: "diff --git a/health.py b/health.py\n+router = APIRouter()",
    diff_stat: "1 file changed, 1 insertion(+)",
    workspace_path: "/tmp/worktrees/session-001",
    inference_turns: 1,
    retry_count: 0,
    next_seq: 7,
    thread_id: "thread-001",
    created_at: new Date().toISOString(),
  };

  const mockApproval: ToolApprovalResponse = {
    id: "approval-test-01",
    session_id: "session-001",
    request_method: "executeCommand",
    command: ["uv", "run", "pytest", "-q"],
    cwd: "/tmp/worktrees/session-001",
    reason: "Codex requests permission to run tests.",
    state: "PENDING",
    created_at: new Date().toISOString(),
    decided_at: null,
    decided_by: null,
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    runtimeApi.setCsrfToken("csrf-mock-token");
    vi.spyOn(runtimeApi, "ensureSession").mockResolvedValue("csrf-mock-token");
    vi.spyOn(runtimeApi, "listRepositories").mockResolvedValue({
      items: [mockRepoUnapproved, mockRepoApproved],
    });
  });

  it("renders Build cockpit header, breadcrumb, and worktree isolation pill", async () => {
    render(
      <MemoryRouter initialEntries={["/app/build"]}>
        <Routes>
          <Route path="/app/build" element={<BuildPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: "Start a build" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /^Build/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/isolated worktree/i)[0]).toBeInTheDocument();
  });

  it("displays local approve-repository command when selected repo is unapproved for writes", async () => {
    render(
      <MemoryRouter initialEntries={["/app/build"]}>
        <Routes>
          <Route path="/app/build" element={<BuildPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Read-only mode:/i)).toBeInTheDocument();
    });

    const expectedCommand = `uv run python -m daftar_api.runtime_cli approve-repository ${mockRepoUnapproved.id}`;
    expect(screen.getByText(expectedCommand)).toBeInTheDocument();
  });

  it("loads active session, displays 3-column cockpit, and pending approval card", async () => {
    vi.spyOn(runtimeApi, "getCodingSession").mockResolvedValue(mockSession);
    vi.spyOn(runtimeApi, "listToolApprovals").mockResolvedValue([mockApproval]);
    vi.spyOn(runtimeApi, "subscribeCodingEvents").mockReturnValue(() => {});

    render(
      <MemoryRouter initialEntries={["/app/build/session-001"]}>
        <Routes>
          <Route path="/app/build/:sessionId" element={<BuildPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByText("Add a health-check endpoint with tests"),
      ).toBeInTheDocument();
    });

    expect(screen.getByText("Awaiting approval")).toBeInTheDocument();
    expect(screen.getByText("workspace write")).toBeInTheDocument();

    // Verify 3-column elements
    expect(screen.getByText(/^Activity$/i)).toBeInTheDocument();
    expect(screen.getByText(/Evidence \/ Test Output/i)).toBeInTheDocument();
    expect(screen.getByText(/Approval Required/i)).toBeInTheDocument();
    expect(screen.getByText("uv run pytest -q")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Approve/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Deny/i })).toBeInTheDocument();
  });

  it("approves pending tool action and updates approval state", async () => {
    vi.spyOn(runtimeApi, "getCodingSession").mockResolvedValue(mockSession);
    vi.spyOn(runtimeApi, "listToolApprovals").mockResolvedValue([mockApproval]);
    vi.spyOn(runtimeApi, "subscribeCodingEvents").mockReturnValue(() => {});

    const decideMock = vi
      .spyOn(runtimeApi, "decideToolApproval")
      .mockResolvedValue({
        ...mockApproval,
        state: "APPROVED",
        decided_by: "local_operator",
        decided_at: new Date().toISOString(),
      });

    render(
      <MemoryRouter initialEntries={["/app/build/session-001"]}>
        <Routes>
          <Route path="/app/build/:sessionId" element={<BuildPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Approve/i }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Approve/i }));

    expect(decideMock).toHaveBeenCalledWith("approval-test-01", "approve");
  });

  it("cancels active session when Stop session is clicked", async () => {
    vi.spyOn(runtimeApi, "getCodingSession").mockResolvedValue(mockSession);
    vi.spyOn(runtimeApi, "listToolApprovals").mockResolvedValue([]);
    vi.spyOn(runtimeApi, "subscribeCodingEvents").mockReturnValue(() => {});

    const cancelMock = vi
      .spyOn(runtimeApi, "cancelCodingSession")
      .mockResolvedValue({
        cancellation_requested: true,
      });

    render(
      <MemoryRouter initialEntries={["/app/build/session-001"]}>
        <Routes>
          <Route path="/app/build/:sessionId" element={<BuildPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Stop session/i }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Stop session/i }));

    expect(cancelMock).toHaveBeenCalledWith("session-001");
  });
});
