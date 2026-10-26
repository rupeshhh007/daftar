import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import App from "../App";
import { api } from "../api/client";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";

const project = "/app/projects/10000000-0000-4000-8000-000000000001";

function open(path: string) {
  window.history.pushState({}, "Daftar", path);
  return render(<App />);
}

describe("Project subsections", () => {
  it("renders the real timeline on overview instead of invented agent activity", async () => {
    open(`${project}?preview=true`);
    expect(await screen.findByRole("region", { name: "Activity events" })).toBeVisible();
    expect(screen.queryByText("Engineer pushed new changes")).not.toBeInTheDocument();
    expect(screen.queryByText("Product Manager updated requirements")).not.toBeInTheDocument();
    expect(screen.queryByText("Reviewer added review comments")).not.toBeInTheDocument();
    expect(screen.queryByText("Manager updated mission plan")).not.toBeInTheDocument();
  });

  it("opens file references without repeating a section heading or claiming live validation", async () => {
    open(`${project}?preview=true#files`);
    const architecture = await screen.findByText("Architecture", {});
    fireEvent.click(architecture);
    expect(screen.getByText("docs/architecture.md")).toBeVisible();
    expect(
      screen.queryByText("Project Context & Contracts"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/OpenAPI Schemas · Validated/),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Review plan" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open build" })).toHaveAttribute(
      "href",
      "/app/build",
    );
  });

  it("keeps subsection URLs in sync and lets the sidebar return to overview", async () => {
    open(`${project}?preview=true#files`);
    fireEvent.click(await screen.findByRole("button", { name: "Settings" }));
    expect(window.location.hash).toBe("#settings");
    expect(
      screen.getByRole("button", { name: "Copy Project ID" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("gemini-2.5-pro / gpt-4o"),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Dashboard" }));
    expect(await screen.findByText("Total Missions")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Overview" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("filters the actual activity list and clears the query", async () => {
    open(`${project}?preview=true#activity`);
    const search = await screen.findByRole("searchbox", {
      name: "Search activity",
    });
    fireEvent.change(search, {
      target: { value: "this-event-does-not-exist" },
    });
    expect(screen.getByText("No matching events")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Clear search activity" }),
    );
    expect(search).toHaveValue("");
    expect(search).toHaveFocus();
    expect(
      screen.queryByText("Audit Trail & Event Log"),
    ).not.toBeInTheDocument();
  });
});

describe("Mission inspector", () => {
  it("switches actual plan, task and activity content with mouse and keyboard", async () => {
    open(`${project}/missions/${FIXTURE_RUN_SNAPSHOT.run.id}?preview=true`);
    expect(
      await screen.findByRole("article", { name: "Plan summary" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Planned tasks" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Tasks" }));
    expect(
      screen.getByRole("region", { name: "Planned tasks" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(FIXTURE_RUN_SNAPSHOT.current_plan!.tasks[0].title),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("article", { name: "Plan summary" }),
    ).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("tab", { name: "Tasks" }), {
      key: "ArrowRight",
    });
    expect(screen.getByRole("tab", { name: "Activity" })).toHaveFocus();
    expect(
      screen.getByRole("searchbox", { name: "Search activity" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Planned tasks" }),
    ).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("tab", { name: "Activity" }), {
      key: "Home",
    });
    expect(screen.getByRole("tab", { name: "Plan" })).toHaveFocus();
    expect(
      screen.getByRole("article", { name: "Plan summary" }),
    ).toBeInTheDocument();
  });

  it("keeps revision feedback while the user checks tasks and activity", async () => {
    open(`${project}/missions/${FIXTURE_RUN_SNAPSHOT.run.id}?preview=true`);
    fireEvent.click(
      await screen.findByRole("button", { name: "Request Changes" }),
    );
    fireEvent.change(
      screen.getByRole("textbox", { name: "Requested changes" }),
      { target: { value: "Add a migration rollback check." } },
    );
    fireEvent.click(screen.getByRole("tab", { name: "Tasks" }));
    expect(
      screen.getByRole("textbox", { name: "Requested changes" }),
    ).toHaveValue("Add a migration rollback check.");
    fireEvent.click(screen.getByRole("tab", { name: "Activity" }));
    expect(
      screen.queryByRole("textbox", { name: "Requested changes" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Plan" }));
    expect(
      screen.getByRole("textbox", { name: "Requested changes" }),
    ).toHaveValue("Add a migration rollback check.");
  });

  it("removes sample plan content immediately when returning to a loading live mission", async () => {
    const pending: ReturnType<typeof api.getRun> = new Promise(() => {});
    const getRun = vi.spyOn(api, "getRun").mockReturnValue(pending);
    const view = open(
      `${project}/missions/${FIXTURE_RUN_SNAPSHOT.run.id}?preview=true`,
    );
    expect(
      await screen.findByRole("article", { name: "Plan summary" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Exit preview" }));
    await waitFor(() => expect(getRun).toHaveBeenCalled());
    expect(screen.queryByText("Sample mission")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("article", { name: "Plan summary" }),
    ).not.toBeInTheDocument();
    view.unmount();
    getRun.mockRestore();
  });

  it("preserves a readable specification disclosure and a truthful sample marker", async () => {
    open(`${project}/missions/${FIXTURE_RUN_SNAPSHOT.run.id}?preview=true`);
    expect(await screen.findByText("Sample mission")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Specification", { exact: true }));
    await waitFor(() =>
      expect(screen.getByLabelText("Plan specification")).toBeVisible(),
    );
    expect(
      screen.queryByText("Architectural Plan Specification"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Return to dashboard" }),
    ).toHaveAttribute("href", `${project}?preview=true`);
  });
});
