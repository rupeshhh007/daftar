import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import App from "../App";

describe("Daftar App Navigation & Visual Layout", () => {
  it("renders Reference 01 landing page with condensed typography and 4-step strip", () => {
    window.history.pushState({}, "Landing", "/");
    render(<App />);

    expect(screen.getByText(/GOOD IDEAS/i)).toBeInTheDocument();
    expect(screen.getByText(/WHOLE TEAM\./i)).toBeInTheDocument();
    expect(screen.getByText(/AI AGENTS\. REAL WORK\./i)).toBeInTheDocument();
    expect(screen.getByText(/OPEN DAFTAR →/i)).toBeInTheDocument();
    expect(screen.getByText(/WATCH DEMO/i)).toBeInTheDocument();

    // 4-step process strip
    expect(screen.getByText("01")).toBeInTheDocument();
    expect(screen.getByText("PLAN")).toBeInTheDocument();
    expect(screen.getByText("02")).toBeInTheDocument();
    expect(screen.getByText("EXECUTE")).toBeInTheDocument();
    expect(screen.getByText("03")).toBeInTheDocument();
    expect(screen.getByText("REVIEW")).toBeInTheDocument();
    expect(screen.getByText("04")).toBeInTheDocument();
    expect(screen.getByText("DEPLOY", { selector: "span" })).toBeInTheDocument();
  });

  it("renders projects workspace selection route at /app", async () => {
    window.history.pushState({}, "Projects", "/app");
    render(<App />);

    expect(await screen.findByRole("heading", { name: /Projects/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /New Project/i })).toBeInTheDocument();
  });

  it("renders Reference 02 developer command center with 4 metric cards and workbench", async () => {
    window.history.pushState({}, "Dashboard", "/app/projects/10000000-0000-4000-8000-000000000001");
    render(<App />);

    // Metric cards
    expect(await screen.findByText(/Total Missions/i)).toBeInTheDocument();
    expect(screen.getByText(/^In Progress$/)).toBeInTheDocument();
    expect(screen.getByText(/^Completed$/)).toBeInTheDocument();
    expect(screen.getByText(/^Awaiting Review$/)).toBeInTheDocument();

    // Mission Composer
    expect(screen.getByText(/What should your team build\?/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Describe your idea, feature, or task\.\.\./i)).toBeInTheDocument();

    // Active missions and workbench
    expect(screen.getByRole("heading", { name: /^Active Missions$/i })).toBeInTheDocument();
    expect(screen.getByText(/Recent Activity/i)).toBeInTheDocument();
    expect(screen.getByText(/Current Mission/i)).toBeInTheDocument();
  });

  it("switches tabs between Overview, Missions and Agents on the dashboard", async () => {
    window.history.pushState({}, "Dashboard", "/app/projects/10000000-0000-4000-8000-000000000001");
    render(<App />);

    // Click Missions tab
    const missionsTab = await screen.findByRole("button", { name: /^Missions$/i });
    fireEvent.click(missionsTab);
    expect(await screen.findByText(/All Project Missions/i)).toBeInTheDocument();

    // Click Overview tab
    const overviewTab = await screen.findByRole("button", { name: /^Overview$/i });
    fireEvent.click(overviewTab);
    expect(await screen.findByText(/Total Missions/i)).toBeInTheDocument();
  });

  it("renders Reference 03 Living Pixel Office with truthful sample preview banner and 4 agents", async () => {
    window.history.pushState({}, "Office", "/app/projects/10000000-0000-4000-8000-000000000001/office?preview=true");
    render(<App />);

    expect(await screen.findByText(/Sample Preview \(4 agents\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Live Activity/i)).toBeInTheDocument();
    expect(screen.getByText(/Office Map/i)).toBeInTheDocument();
  });

  it("truthfully displays offline state when not in preview mode and backend is offline", async () => {
    window.history.pushState({}, "Office", "/app/projects/10000000-0000-4000-8000-000000000001/office");
    render(<App />);

    expect(await screen.findByText(/API Offline \(0 active\)/i)).toBeInTheDocument();
  });

  it("exits preview cleanly from office route without fixture reentry across rerender", async () => {
    window.history.pushState({}, "Office", "/app/projects/10000000-0000-4000-8000-000000000001/office?preview=true");
    const { rerender } = render(<App />);

    expect(await screen.findByText(/SAMPLE PREVIEW MODE/i)).toBeInTheDocument();
    expect(screen.getByText(/Sample Preview \(4 agents\)/i)).toBeInTheDocument();

    const returnBtn = screen.getByRole("button", { name: /Return to Authoritative Live Backend/i });
    fireEvent.click(returnBtn);

    // Banner must disappear immediately
    expect(screen.queryByText(/SAMPLE PREVIEW MODE/i)).not.toBeInTheDocument();
    expect(window.location.search).not.toContain("preview=true");

    // Must remain absent across rerender and URL/router state agrees
    rerender(<App />);
    expect(screen.queryByText(/SAMPLE PREVIEW MODE/i)).not.toBeInTheDocument();
    expect(window.location.search).not.toContain("preview=true");
    expect(screen.getByText(/API Offline \(0 active\)/i)).toBeInTheDocument();
  });

  it("distinguishes API connected, 2 agent roles enabled, 0 active when backend has no active run", async () => {
    const { api } = await import("../api/client");
    const healthSpy = vi.spyOn(api, "health").mockResolvedValue({ status: "healthy", version: "0.1.0" } as any);
    const listSpy = vi.spyOn(api, "listProjects").mockResolvedValue({
      items: [
        {
          id: "10000000-0000-4000-8000-000000000001",
          workspace_id: "ws-1",
          name: "test-workspace",
          description: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
      total: 1,
    } as any);
    const getAgentsSpy = vi.spyOn(api, "getAgents").mockResolvedValue({
      agents: [
        { id: "ag-mgr", project_id: "10000000-0000-4000-8000-000000000001", role: "MANAGER", display_name: "Manager", enabled: true, status: "IDLE", system_prompt: null },
        { id: "ag-pm", project_id: "10000000-0000-4000-8000-000000000001", role: "PRODUCT_MANAGER", display_name: "Product Manager", enabled: true, status: "IDLE", system_prompt: null },
        { id: "ag-eng", project_id: "10000000-0000-4000-8000-000000000001", role: "ENGINEER", display_name: "Engineer", enabled: false, status: "NOT_ACTIVATED", system_prompt: null },
        { id: "ag-rev", project_id: "10000000-0000-4000-8000-000000000001", role: "REVIEWER", display_name: "Reviewer", enabled: false, status: "NOT_ACTIVATED", system_prompt: null },
      ],
    } as any);

    window.history.pushState({}, "Office", "/app/projects/10000000-0000-4000-8000-000000000001/office");
    render(<App />);

    // Assert truthful label: API Connected • 0 active (2 roles enabled)
    expect(await screen.findByText(/API Connected • 0 active \(2 roles enabled\)/i)).toBeInTheDocument();

    // Assert sidebar badge: 0 ACTIVE • 2 ROLES
    expect(screen.getByText(/0 ACTIVE • 2 ROLES/i)).toBeInTheDocument();

    // Assert NO false online claim
    expect(screen.queryByText(/agents online/i)).not.toBeInTheDocument();

    healthSpy.mockRestore();
    listSpy.mockRestore();
    getAgentsSpy.mockRestore();
  });
});
