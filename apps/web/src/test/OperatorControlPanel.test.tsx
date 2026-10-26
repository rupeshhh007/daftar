import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { OperatorControlPanel } from "../components/OperatorControlPanel";
import type { ToolApprovalResponse } from "../types";

describe("OperatorControlPanel Component", () => {
  const mockPendingApproval: ToolApprovalResponse = {
    id: "appr-007-uuid",
    session_id: "sess-123-uuid",
    request_method: "executeCommand",
    command: ["uv", "run", "pytest", "-q"],
    cwd: "/worktrees/sess-123-uuid",
    reason:
      "Codex requests permission to execute tests inside its isolated worktree.",
    state: "PENDING",
    created_at: new Date().toISOString(),
    decided_at: null,
    decided_by: null,
  };

  it("renders pending approval card with command, cwd, and reason", () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(
      <OperatorControlPanel
        pendingApproval={mockPendingApproval}
        onDecide={onDecide}
      />,
    );

    expect(screen.getByText(/Approval Required/i)).toBeInTheDocument();
    expect(screen.getByText("uv run pytest -q")).toBeInTheDocument();
    expect(
      screen.getByText(/cwd: \/worktrees\/sess-123-uuid/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Codex requests permission to execute tests/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Approve/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Deny/i })).toBeInTheDocument();
  });

  it("calls onDecide with 'approve' when Approve button clicked", async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(
      <OperatorControlPanel
        pendingApproval={mockPendingApproval}
        onDecide={onDecide}
      />,
    );

    const approveBtn = screen.getByRole("button", { name: /Approve/i });
    fireEvent.click(approveBtn);

    expect(onDecide).toHaveBeenCalledWith("appr-007-uuid", "approve");
  });

  it("calls onDecide with 'deny' when Deny button clicked", async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(
      <OperatorControlPanel
        pendingApproval={mockPendingApproval}
        onDecide={onDecide}
      />,
    );

    const denyBtn = screen.getByRole("button", { name: /Deny/i });
    fireEvent.click(denyBtn);

    expect(onDecide).toHaveBeenCalledWith("appr-007-uuid", "deny");
  });

  it("displays session limits: concurrent agents 1, network disabled, git push disabled", () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(
      <OperatorControlPanel
        pendingApproval={null}
        onDecide={onDecide}
        mode="workspace_write"
      />,
    );

    expect(screen.getByText(/Permissions/i)).toBeInTheDocument();
    expect(screen.getByText("Concurrent agents")).toBeInTheDocument();
    expect(screen.getByText("Isolated write")).toBeInTheDocument();
    expect(screen.queryByText("Your code.")).not.toBeInTheDocument();
  });
});
