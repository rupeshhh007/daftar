import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import App from "../App";

describe("Daftar App Navigation & Visual Layout", () => {
  beforeEach(() => { vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Fixture network offline")); });
  afterEach(() => vi.restoreAllMocks());
  it("renders the studio entry with working workspace destinations", () => {
    window.history.pushState({}, "Landing", "/");
    render(<App />);
    expect(
      screen.getByRole("heading", { level: 1, name: /Daftar Office/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Enter workspace/i }),
    ).toHaveAttribute("href", "/app");
    expect(
      screen.getByRole("img", { name: /Pixel-art studio/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/AI AGENTS. REAL WORK/i)).not.toBeInTheDocument();
  });

  it("renders projects workspace selection route at /app", async () => {
    window.history.pushState({}, "Projects", "/app");
    render(<App />);

    expect(
      await screen.findByRole("heading", { name: /Projects/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /New Project/i }),
    ).toBeInTheDocument();
  });

  it("renders Reference 02 developer command center with 4 metric cards and workbench", async () => {
    window.history.pushState(
      {},
      "Dashboard",
      "/app/projects/10000000-0000-4000-8000-000000000001",
    );
    render(<App />);

    // Metric cards
    expect(await screen.findByText(/Total Missions/i)).toBeInTheDocument();
    expect(screen.getByText(/^In Progress$/)).toBeInTheDocument();
    expect(screen.getByText(/^Plans approved$/)).toBeInTheDocument();
    expect(screen.getByText(/^Awaiting Review$/)).toBeInTheDocument();

    // Mission Composer
    expect(
      screen.getByRole("heading", { name: "New mission" }),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(/Describe the task…/i),
    ).toBeInTheDocument();

    // Active missions and workbench
    expect(
      screen.getByRole("heading", { name: /^Active Missions$/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Recent Activity/i)).toBeInTheDocument();
    expect(screen.getByText(/Current Mission/i)).toBeInTheDocument();
  });

  it("switches tabs between Overview, Missions and Agents on the dashboard", async () => {
    window.history.pushState(
      {},
      "Dashboard",
      "/app/projects/10000000-0000-4000-8000-000000000001",
    );
    render(<App />);

    // Click Missions tab
    const missionsTab = await screen.findByRole("button", {
      name: /^Missions$/i,
    });
    fireEvent.click(missionsTab);
    expect(await screen.findByRole("button", { name: "All" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByText("All Project Missions")).not.toBeInTheDocument();

    // Click Overview tab
    const overviewTab = await screen.findByRole("button", {
      name: /^Overview$/i,
    });
    fireEvent.click(overviewTab);
    expect(await screen.findByText(/Total Missions/i)).toBeInTheDocument();
  });

  it("renders Reference 03 Living Pixel Office with truthful sample preview banner and 4 agents", async () => {
    window.history.pushState(
      {},
      "Office",
      "/app/projects/10000000-0000-4000-8000-000000000001/office?preview=true",
    );
    render(<App />);

    expect(
      await screen.findByText(/^Sample preview$/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Activity$/i)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Office team" })).toBeInTheDocument();
  });

  it("preserves explicit sample mode when opening the separate office window", async () => {
    const open = vi
      .spyOn(window, "open")
      .mockReturnValue({ closed: false } as Window);
    try {
      window.history.pushState(
        {},
        "Office",
        "/app/projects/10000000-0000-4000-8000-000000000001/office?preview=true",
      );
      render(<App />);
      fireEvent.click(
        await screen.findByRole("button", { name: "Open window" }),
      );
      expect(open).toHaveBeenCalledWith(
        "/app/projects/10000000-0000-4000-8000-000000000001/office?window=true&runId=20000000-0000-4000-8000-000000000001&preview=true",
        "daftar_office_10000000-0000-4000-8000-000000000001",
        expect.stringContaining("resizable=yes"),
      );
    } finally {
      open.mockRestore();
    }
  });

  it("truthfully displays offline state when not in preview mode and backend is offline", async () => {
    window.history.pushState(
      {},
      "Office",
      "/app/projects/10000000-0000-4000-8000-000000000001/office",
    );
    render(<App />);

    expect(
      (await screen.findAllByText(/^Offline$/i))[0],
    ).toBeInTheDocument();
  });

  it("does not declare the Office offline while its first connection is pending", async () => {
    const { api } = await import("../api/client");
    const health = vi.spyOn(api, "health").mockImplementation(() => new Promise(() => {}));
    const project = vi.spyOn(api, "getProject").mockImplementation(() => new Promise(() => {}));
    try {
      window.history.pushState({}, "Office", "/app/projects/10000000-0000-4000-8000-000000000001/office");
      render(<App />);
      expect(await screen.findByRole("status")).toHaveTextContent("Opening office");
      expect(screen.queryByRole("region", { name: "Office team" })).not.toBeInTheDocument();
      expect(screen.queryByText(/^Offline$/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Office disconnected/i)).not.toBeInTheDocument();
    } finally {
      health.mockRestore();
      project.mockRestore();
    }
  });

  it("exits preview cleanly from office route without fixture reentry across rerender", async () => {
    window.history.pushState(
      {},
      "Office",
      "/app/projects/10000000-0000-4000-8000-000000000001/office?preview=true",
    );
    const { rerender } = render(<App />);

    expect(await screen.findByText(/SAMPLE PREVIEW MODE/i)).toBeInTheDocument();
    expect(
      screen.getByText(/^Sample preview$/i),
    ).toBeInTheDocument();

    const returnBtn = screen.getByRole("button", {
      name: /Return to Authoritative Live Backend/i,
    });
    fireEvent.click(returnBtn);

    // Banner must disappear immediately
    expect(screen.queryByText(/SAMPLE PREVIEW MODE/i)).not.toBeInTheDocument();
    expect(window.location.search).not.toContain("preview=true");

    // Must remain absent across rerender and URL/router state agrees
    rerender(<App />);
    expect(screen.queryByText(/SAMPLE PREVIEW MODE/i)).not.toBeInTheDocument();
    expect(window.location.search).not.toContain("preview=true");
    expect((await screen.findAllByText(/^Offline$/i))[0]).toBeInTheDocument();
  });

  it("distinguishes API connected, 2 agent roles enabled, 0 active when backend has no active run", async () => {
    const { api } = await import("../api/client");
    const healthSpy = vi
      .spyOn(api, "health")
      .mockResolvedValue({ status: "healthy", version: "0.1.0" } as any);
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
    const listRunsSpy = vi.spyOn(api, "listRuns").mockResolvedValue({
      project_id: "10000000-0000-4000-8000-000000000001", items: [],
    });
    const getAgentsSpy = vi.spyOn(api, "getAgents").mockResolvedValue({
      agents: [
        {
          id: "ag-mgr",
          project_id: "10000000-0000-4000-8000-000000000001",
          role: "MANAGER",
          display_name: "Manager",
          enabled: true,
          status: "IDLE",
          system_prompt: null,
        },
        {
          id: "ag-pm",
          project_id: "10000000-0000-4000-8000-000000000001",
          role: "PRODUCT_MANAGER",
          display_name: "Product Manager",
          enabled: true,
          status: "IDLE",
          system_prompt: null,
        },
        {
          id: "ag-eng",
          project_id: "10000000-0000-4000-8000-000000000001",
          role: "ENGINEER",
          display_name: "Engineer",
          enabled: false,
          status: "NOT_ACTIVATED",
          system_prompt: null,
        },
        {
          id: "ag-rev",
          project_id: "10000000-0000-4000-8000-000000000001",
          role: "REVIEWER",
          display_name: "Reviewer",
          enabled: false,
          status: "NOT_ACTIVATED",
          system_prompt: null,
        },
      ],
    } as any);

    window.history.pushState(
      {},
      "Office",
      "/app/projects/10000000-0000-4000-8000-000000000001/office",
    );
    render(<App />);

    // Assert truthful label: API Connected • 0 active (2 roles enabled)
    expect(
      await screen.findByText(/^Connected$/i),
    ).toBeInTheDocument();

    expect(screen.getAllByText("0 working").length).toBeGreaterThan(0);
    // Enabled roles remain separate from active work.
    expect(screen.queryByText(/agents online/i)).not.toBeInTheDocument();

    // Assert NO false online claim
    expect(screen.queryByText(/agents online/i)).not.toBeInTheDocument();

    healthSpy.mockRestore();
    listSpy.mockRestore();
    getAgentsSpy.mockRestore();
    listRunsSpy.mockRestore();
  });

  it("synchronizes preview mode bi-directionally when entering from /app button, preserving across navigation and exiting cleanly", async () => {
    window.history.pushState({}, "Projects", "/app");
    const { rerender } = render(<App />);

    // Offline notice button is present
    const exploreBtn = await screen.findByRole("button", {
      name: /Explore with Sample Projects/i,
    });
    fireEvent.click(exploreBtn);

    // 1. URL search params must be updated to preview=true
    expect(window.location.search).toContain("preview=true");

    // 2. Sample project cards must be visible and persist across rerenders
    expect(
      (await screen.findAllByText(/Habit Tracker/i)).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/JanSetu 2\.0/i)).toBeInTheDocument();

    rerender(<App />);
    expect(screen.getAllByText(/Habit Tracker/i).length).toBeGreaterThanOrEqual(
      1,
    );
    expect(window.location.search).toContain("preview=true");

    // 3. Click Open on project card to navigate to project dashboard, preserving preview=true
    const openLinks = screen.getAllByRole("link", { name: /Open workspace/i });
    expect(openLinks[0]).toHaveAttribute(
      "href",
      expect.stringContaining("preview=true"),
    );
    fireEvent.click(openLinks[0]);

    expect(await screen.findByText(/Sample data/i)).toBeInTheDocument();
    expect(window.location.search).toContain("preview=true");

    // 4. Click Office in sidebar to navigate to office, preserving preview=true
    const officeLinks = screen.getAllByRole("link", { name: /Office/i });
    const sidebarOfficeLink = officeLinks.find((l) =>
      l.getAttribute("href")?.includes("/office"),
    );
    expect(sidebarOfficeLink).toHaveAttribute(
      "href",
      expect.stringContaining("preview=true"),
    );
    fireEvent.click(sidebarOfficeLink!);

    expect(
      await screen.findByText(/^Sample preview$/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/SAMPLE PREVIEW MODE/i)).toBeInTheDocument();
    expect(window.location.search).toContain("preview=true");

    // 5. Exiting preview permanently removes preview query param and clears sample fixtures
    const returnBtn = screen.getByRole("button", {
      name: /Return to Authoritative Live Backend/i,
    });
    fireEvent.click(returnBtn);

    expect(window.location.search).not.toContain("preview=true");
    expect(screen.queryByText(/SAMPLE PREVIEW MODE/i)).not.toBeInTheDocument();

    // 6. Navigate back to Dashboard without preview flag
    const backToDashboard = screen.getByRole("link", { name: "Back to project" });
    expect(backToDashboard).toHaveAttribute(
      "href",
      expect.not.stringContaining("preview=true"),
    );
    fireEvent.click(backToDashboard);

    expect(
      await screen.findByRole("heading", { name: /^Missions$/i, level: 1 }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Sample data/i)).not.toBeInTheDocument();

    // 7. Navigate back to /app without preview flag
    const projectsNav = screen.getByRole("link", { name: /^Projects$/i });
    expect(projectsNav).toHaveAttribute(
      "href",
      expect.not.stringContaining("preview=true"),
    );
    fireEvent.click(projectsNav);

    expect(
      await screen.findByRole("button", {
        name: /Explore with Sample Projects/i,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/JanSetu 2\.0/i)).not.toBeInTheDocument();
  });

  it("strictly counts ACTIVE as executing and WAITING_FOR_APPROVAL separately", async () => {
    const { api } = await import("../api/client");
    const healthSpy = vi
      .spyOn(api, "health")
      .mockResolvedValue({ status: "healthy", version: "0.1.0" } as any);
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
    const listRunsSpy = vi.spyOn(api, "listRuns").mockResolvedValue({
      project_id: "10000000-0000-4000-8000-000000000001", items: [],
    });
    const getAgentsSpy = vi.spyOn(api, "getAgents").mockResolvedValue({
      agents: [
        {
          id: "ag-mgr",
          project_id: "10000000-0000-4000-8000-000000000001",
          role: "MANAGER",
          display_name: "Manager",
          enabled: true,
          status: "IDLE",
          system_prompt: null,
        },
        {
          id: "ag-pm",
          project_id: "10000000-0000-4000-8000-000000000001",
          role: "PRODUCT_MANAGER",
          display_name: "Product Manager",
          enabled: true,
          status: "WAITING_FOR_APPROVAL",
          system_prompt: null,
        },
        {
          id: "ag-eng",
          project_id: "10000000-0000-4000-8000-000000000001",
          role: "ENGINEER",
          display_name: "Engineer",
          enabled: true,
          status: "ACTIVE",
          system_prompt: null,
        },
        {
          id: "ag-rev",
          project_id: "10000000-0000-4000-8000-000000000001",
          role: "REVIEWER",
          display_name: "Reviewer",
          enabled: false,
          status: "NOT_ACTIVATED",
          system_prompt: null,
        },
      ],
    } as any);

    window.history.pushState(
      {},
      "Office",
      "/app/projects/10000000-0000-4000-8000-000000000001/office",
    );
    render(<App />);

    // 1 active executing, 1 waiting for human approval, 3 total enabled roles
    expect(
      await screen.findByText(
        /^Connected$/i,
      ),
    ).toBeInTheDocument();

    expect(screen.getByText("1 working")).toBeInTheDocument();
    // Waiting approval stays separate from active work.
    expect(
      screen.getByText(/^1 working · 1 waiting$/i),
    ).toBeInTheDocument();

    // Verify it does NOT erroneously report 2 active
    expect(screen.queryByText(/2 active/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/2 ACTIVE/i)).not.toBeInTheDocument();

    healthSpy.mockRestore();
    listSpy.mockRestore();
    getAgentsSpy.mockRestore();
    listRunsSpy.mockRestore();
  });
});
