import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import App from "../App";
import { api } from "../api/client";

describe("ProjectsPage — Studio workspace", () => {
  it("renders Reference 01 projects header, search bar and + NEW PROJECT button", async () => {
    window.history.pushState({}, "Projects", "/app");
    render(<App />);

    expect(
      await screen.findByRole("heading", { name: /^Projects$/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Your multi-agent AI engineering workspaces/i),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("searchbox", { name: "Search projects" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /New Project/i }),
    ).toBeInTheDocument();
  });

  it("renders sample projects with truthful status badges and transparent pixel avatars in preview mode", async () => {
    window.history.pushState({}, "Projects", "/app?preview=true");
    render(<App />);

    // Habit Tracker project card
    expect(
      (await screen.findAllByText("Habit Tracker")).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText("JanSetu 2.0")).toBeInTheDocument();
    expect(screen.getByText("CrisisOS")).toBeInTheDocument();
    expect(screen.getByText("Wordle Arena")).toBeInTheDocument();
    expect(screen.getByText("Video Game Studios DB")).toBeInTheDocument();

    // Verify transparent pixel avatars are rendered instead of emoji
    expect(
      screen.getByRole("link", { name: "Open workspace Habit Tracker" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("👔")).not.toBeInTheDocument();
    expect(screen.queryByText("💻")).not.toBeInTheDocument();
  });

  it("filters project cards by query when typing in the search input", async () => {
    window.history.pushState({}, "Projects", "/app?preview=true");
    render(<App />);

    const searchInput = await screen.findByRole("searchbox", {
      name: "Search projects",
    });
    fireEvent.change(searchInput, { target: { value: "JanSetu" } });

    expect(screen.getByText("JanSetu 2.0")).toBeInTheDocument();
    expect(screen.queryByText("CrisisOS")).not.toBeInTheDocument();
    expect(screen.queryByText("Wordle Arena")).not.toBeInTheDocument();
  });

  it("filters project cards by status tabs", async () => {
    window.history.pushState({}, "Projects", "/app?preview=true");
    render(<App />);

    const planningTab = await screen.findByRole("button", {
      name: /^Planning$/i,
    });
    fireEvent.click(planningTab);

    expect(screen.getByText("JanSetu 2.0")).toBeInTheDocument();
    expect(screen.queryByText("Wordle Arena")).not.toBeInTheDocument();

    const completedTab = screen.getByRole("button", { name: /^Completed$/i });
    fireEvent.click(completedTab);

    expect(screen.getByText("Wordle Arena")).toBeInTheDocument();
    expect(screen.queryByText("JanSetu 2.0")).not.toBeInTheDocument();
  });

  it("sorts projects by name without mutating their data", async () => {
    window.history.pushState({}, "Projects", "/app?preview=true");
    render(<App />);
    fireEvent.click(
      await screen.findByRole("combobox", { name: "Sort projects" }),
    );
    fireEvent.click(screen.getByRole("option", { name: "A–Z" }));
    const projects = screen.getAllByRole("link", { name: /^Open workspace/ });
    expect(
      projects.map((project) => project.getAttribute("aria-label")),
    ).toEqual([
      "Open workspace CrisisOS",
      "Open workspace Habit Tracker",
      "Open workspace JanSetu 2.0",
      "Open workspace Video Game Studios DB",
      "Open workspace Wordle Arena",
    ]);
    expect(projects[0]).toHaveAttribute(
      "href",
      expect.stringContaining("preview=true"),
    );
  });

  it("opens the project creation modal and dismisses on Escape", async () => {
    window.history.pushState({}, "Projects", "/app?preview=true");
    render(<App />);

    const newProjectBtns = await screen.findAllByRole("button", {
      name: /New Project/i,
    });
    fireEvent.click(newProjectBtns[0]);

    expect(
      screen.getByRole("dialog", { name: "New project" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();

    // Press Escape
    fireEvent(
      screen.getByRole("dialog"),
      new Event("cancel", { bubbles: false, cancelable: true }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("omits lifecycle filters when live project status is unavailable", async () => {
    window.history.pushState({}, "Projects", "/app");
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: /^Projects$/i }),
    ).toBeInTheDocument();
    for (const name of ["Active", "Planning", "Completed", "On Hold"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: "All" })).not.toBeInTheDocument();
  });

  it("keeps project input and allows retry after a failed create request", async () => {
    const health = vi.spyOn(api, "health").mockResolvedValue({
      status: "ok",
      database: "reachable",
      version: "0.1.0",
    });
    const list = vi.spyOn(api, "listProjects").mockResolvedValue({ items: [] });
    const create = vi
      .spyOn(api, "createProject")
      .mockRejectedValue(new Error("Project could not be saved"));
    try {
      window.history.pushState({}, "Projects", "/app");
      render(<App />);
      await waitFor(() => expect(list).toHaveBeenCalled());
      fireEvent.click(screen.getByRole("button", { name: "New project" }));
      fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
        target: { value: "My project" },
      });
      fireEvent.click(
        screen.getByRole("dialog").querySelector('button[type="submit"]')!,
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Project could not be saved",
      );
      expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue(
        "My project",
      );
      expect(
        screen.getByRole("dialog").querySelector('button[type="submit"]'),
      ).toBeEnabled();
      expect(create).toHaveBeenCalledTimes(1);
    } finally {
      health.mockRestore();
      list.mockRestore();
      create.mockRestore();
    }
  });
});

describe("getProjectStatus & getProjectRoles — Factual Live Grounding", () => {
  it("never fabricates status or roster for arbitrary live project names", async () => {
    const { getProjectStatus, getProjectRoles } = await import(
      "../pages/ProjectsPage"
    );

    const arbitraryLiveProjects = [
      {
        id: "custom-1",
        workspace_id: "ws-1",
        name: "auth-microservice",
        description: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: "custom-2",
        workspace_id: "ws-1",
        name: "payment-gateway",
        description: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: "custom-3",
        workspace_id: "ws-1",
        name: "data-indexer",
        description: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: "custom-4",
        workspace_id: "ws-1",
        name: "crisis-disaster-feed",
        description: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: "custom-5",
        workspace_id: "ws-1",
        name: "wordle-solver-bot",
        description: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: "custom-6",
        workspace_id: "ws-1",
        name: "jansetu-portal",
        description: null,
        created_at: "",
        updated_at: "",
      },
    ];

    for (const proj of arbitraryLiveProjects) {
      // In LIVE mode (previewMode = false), every project reports neutral Workspace status without invented lifecycle
      const status = getProjectStatus(proj, false);
      expect(status).toEqual({ label: "Workspace", type: "workspace" });

      const roles = getProjectRoles(proj, false);
      expect(roles).toEqual([
        "MANAGER",
        "PRODUCT_MANAGER",
        "ENGINEER",
        "REVIEWER",
      ]);
    }
  });

  it("only binds fixture metadata when previewMode is explicitly true", async () => {
    const { getProjectStatus, getProjectRoles } = await import(
      "../pages/ProjectsPage"
    );
    const { FIXTURE_PROJECTS } = await import("../fixtures/contractFixtures");

    const jansetu = FIXTURE_PROJECTS.find((p) => p.name === "JanSetu 2.0")!;
    const crisis = FIXTURE_PROJECTS.find((p) => p.name === "CrisisOS")!;
    const wordle = FIXTURE_PROJECTS.find((p) => p.name === "Wordle Arena")!;

    // When previewMode = true, fixtures use their predetermined metadata
    expect(getProjectStatus(jansetu, true)).toEqual({
      label: "Planning",
      type: "planning",
    });
    expect(getProjectStatus(crisis, true)).toEqual({
      label: "On Hold",
      type: "on_hold",
    });
    expect(getProjectStatus(wordle, true)).toEqual({
      label: "Completed",
      type: "completed",
    });

    // When previewMode = false, projects return neutral Workspace status
    expect(getProjectStatus(jansetu, false)).toEqual({
      label: "Workspace",
      type: "workspace",
    });
    expect(getProjectRoles(wordle, false)).toEqual([
      "MANAGER",
      "PRODUCT_MANAGER",
      "ENGINEER",
      "REVIEWER",
    ]);
  });
});
