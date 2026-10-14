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
});
