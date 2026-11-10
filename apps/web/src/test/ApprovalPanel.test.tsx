import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ApprovalPanel } from "../components/ApprovalPanel";
import { OfficeProvider } from "../context/OfficeContext";
import { ProjectProvider } from "../context/ProjectContext";

describe("ApprovalPanel", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(global, "fetch").mockResolvedValue({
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
  });
  const renderPanel = (onDecision = vi.fn()) => {
    return render(
      <ProjectProvider>
        <OfficeProvider>
          <ApprovalPanel expectedVersion={1} onDecisionSubmitted={onDecision} />
        </OfficeProvider>
      </ProjectProvider>,
    );
  };

  it("renders the approval gate header and action buttons", () => {
    renderPanel();
    expect(screen.getByText(/^Review plan$/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Approve Plan/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Request Changes/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reject/i })).toBeInTheDocument();
  });

  it("triggers approve decision callback", async () => {
    const onDecision = vi.fn();
    renderPanel(onDecision);

    const approveBtn = screen.getByRole("button", { name: /Approve Plan/i });
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(onDecision).toHaveBeenCalledWith("approve");
    });
  });

  it("reveals feedback input when requesting changes", async () => {
    renderPanel();

    const requestChangesBtn = screen.getByRole("button", {
      name: /Request Changes/i,
    });
    fireEvent.click(requestChangesBtn);

    expect(
      screen.getByPlaceholderText(/Describe the changes/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Submit Revisions/i }),
    ).toBeInTheDocument();
  });
});
