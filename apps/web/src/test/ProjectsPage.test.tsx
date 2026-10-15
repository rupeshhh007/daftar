import { describe, expect, it } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import App from "../App";

describe("ProjectsPage — Editorial Direction (Reference 01)", () => {
  it("renders Reference 01 projects header, search bar and + NEW PROJECT button", async () => {
    window.history.pushState({}, "Projects", "/app");
    render(<App />);

    expect(await screen.findByRole("heading", { name: /^Projects$/i })).toBeInTheDocument();
    expect(screen.getByText(/Your multi-agent AI engineering workspaces\./i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Search projects\.\.\. \(⌘K\)/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /New Project/i })).toBeInTheDocument();
  });

  it("renders sample projects with truthful status badges and transparent pixel avatars in preview mode", async () => {
    window.history.pushState({}, "Projects", "/app?preview=true");
    render(<App />);

    // Habit Tracker project card
    expect((await screen.findAllByText("Habit Tracker")).length).toBeGreaterThan(0);
    expect(screen.getByText("JanSetu 2.0")).toBeInTheDocument();
    expect(screen.getByText("CrisisOS")).toBeInTheDocument();
    expect(screen.getByText("Wordle Arena")).toBeInTheDocument();
    expect(screen.getByText("Video Game Studios DB")).toBeInTheDocument();

    // Verify transparent pixel avatars are rendered instead of emoji
    const avatars = screen.getAllByRole("img");
    expect(avatars.length).toBeGreaterThan(0);
    expect(screen.queryByText("👔")).not.toBeInTheDocument();
    expect(screen.queryByText("💻")).not.toBeInTheDocument();
  });

  it("filters project cards by query when typing in the search input", async () => {
    window.history.pushState({}, "Projects", "/app?preview=true");
    render(<App />);

    const searchInput = await screen.findByPlaceholderText(/Search projects\.\.\. \(⌘K\)/i);
    fireEvent.change(searchInput, { target: { value: "JanSetu" } });

    expect(screen.getByText("JanSetu 2.0")).toBeInTheDocument();
    expect(screen.queryByText("CrisisOS")).not.toBeInTheDocument();
    expect(screen.queryByText("Wordle Arena")).not.toBeInTheDocument();
  });

  it("filters project cards by status tabs", async () => {
    window.history.pushState({}, "Projects", "/app?preview=true");
    render(<App />);

    const planningTab = await screen.findByRole("button", { name: /^Planning$/i });
    fireEvent.click(planningTab);

    expect(screen.getByText("JanSetu 2.0")).toBeInTheDocument();
    expect(screen.queryByText("Wordle Arena")).not.toBeInTheDocument();

    const completedTab = screen.getByRole("button", { name: /^Completed$/i });
    fireEvent.click(completedTab);

    expect(screen.getByText("Wordle Arena")).toBeInTheDocument();
    expect(screen.queryByText("JanSetu 2.0")).not.toBeInTheDocument();
  });

  it("opens the project creation modal and dismisses on Escape", async () => {
    window.history.pushState({}, "Projects", "/app?preview=true");
    render(<App />);

    const newProjectBtns = await screen.findAllByRole("button", { name: /New Project/i });
    fireEvent.click(newProjectBtns[0]);

    expect(screen.getByText(/Initialize Engineering Project/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/e\.g\. distributed-task-queue/i)).toBeInTheDocument();

    // Press Escape
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText(/Initialize Engineering Project/i)).not.toBeInTheDocument();
  });

  it("disables ungrounded filters (Planning, Completed, On Hold) in live mode", async () => {
    window.history.pushState({}, "Projects", "/app");
    render(<App />);

    expect(await screen.findByRole("heading", { name: /^Projects$/i })).toBeInTheDocument();

    const planningBtn = screen.getByRole("button", { name: /^Planning$/i });
    const completedBtn = screen.getByRole("button", { name: /^Completed$/i });
    const onHoldBtn = screen.getByRole("button", { name: /^On Hold$/i });

    expect(planningBtn).toBeDisabled();
    expect(completedBtn).toBeDisabled();
    expect(onHoldBtn).toBeDisabled();

    // Active, Planning, Completed, On Hold lifecycle filters must be disabled in live mode
    const activeBtn = screen.getByRole("button", { name: /^Active$/i });
    expect(activeBtn).toBeDisabled();

    // All button must remain enabled
    const allBtn = screen.getByRole("button", { name: /^All/i });
    expect(allBtn).not.toBeDisabled();
  });
});

describe("getProjectStatus & getProjectRoles — Factual Live Grounding", () => {
  it("never fabricates status or roster for arbitrary live project names", async () => {
    const { getProjectStatus, getProjectRoles } = await import("../pages/ProjectsPage");

    const arbitraryLiveProjects = [
      { id: "custom-1", workspace_id: "ws-1", name: "auth-microservice", description: null, created_at: "", updated_at: "" },
      { id: "custom-2", workspace_id: "ws-1", name: "payment-gateway", description: null, created_at: "", updated_at: "" },
      { id: "custom-3", workspace_id: "ws-1", name: "data-indexer", description: null, created_at: "", updated_at: "" },
      { id: "custom-4", workspace_id: "ws-1", name: "crisis-disaster-feed", description: null, created_at: "", updated_at: "" },
      { id: "custom-5", workspace_id: "ws-1", name: "wordle-solver-bot", description: null, created_at: "", updated_at: "" },
      { id: "custom-6", workspace_id: "ws-1", name: "jansetu-portal", description: null, created_at: "", updated_at: "" },
    ];

    for (const proj of arbitraryLiveProjects) {
      // In LIVE mode (previewMode = false), every project reports neutral Workspace status without invented lifecycle
      const status = getProjectStatus(proj, false);
      expect(status).toEqual({ label: "Workspace", type: "workspace" });

      const roles = getProjectRoles(proj, false);
      expect(roles).toEqual(["MANAGER", "PRODUCT_MANAGER", "ENGINEER", "REVIEWER"]);
    }
  });

  it("only binds fixture metadata when previewMode is explicitly true", async () => {
    const { getProjectStatus, getProjectRoles } = await import("../pages/ProjectsPage");
    const { FIXTURE_PROJECTS } = await import("../fixtures/contractFixtures");

    const jansetu = FIXTURE_PROJECTS.find((p) => p.name === "JanSetu 2.0")!;
    const crisis = FIXTURE_PROJECTS.find((p) => p.name === "CrisisOS")!;
    const wordle = FIXTURE_PROJECTS.find((p) => p.name === "Wordle Arena")!;

    // When previewMode = true, fixtures use their predetermined metadata
    expect(getProjectStatus(jansetu, true)).toEqual({ label: "Planning", type: "planning" });
    expect(getProjectStatus(crisis, true)).toEqual({ label: "On Hold", type: "on_hold" });
    expect(getProjectStatus(wordle, true)).toEqual({ label: "Completed", type: "completed" });

    // When previewMode = false, projects return neutral Workspace status
    expect(getProjectStatus(jansetu, false)).toEqual({ label: "Workspace", type: "workspace" });
    expect(getProjectRoles(wordle, false)).toEqual(["MANAGER", "PRODUCT_MANAGER", "ENGINEER", "REVIEWER"]);
  });
});

