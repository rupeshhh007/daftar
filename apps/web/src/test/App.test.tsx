import { describe, expect, it } from "vitest";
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

    expect(await screen.findByText(/Offline \(0 agents online\)/i)).toBeInTheDocument();
  });

  it("exits preview cleanly: strips ?preview=true from URL and returns to live offline state without fixture leaks", async () => {
    window.history.pushState({}, "Dashboard", "/app/projects/10000000-0000-4000-8000-000000000001?preview=true");
    render(<App />);

    const returnBtn = await screen.findByRole("button", { name: /Return to Live State/i });
    expect(returnBtn).toBeInTheDocument();

    fireEvent.click(returnBtn);

    expect(window.location.search).not.toContain("preview=true");
    expect(screen.queryByText(/Fixture Showcase Preview/i)).not.toBeInTheDocument();
  });
});
