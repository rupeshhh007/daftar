import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { compareChanges, ReviewDesk } from "../components/ReviewDesk";
import { historyFor, replayAgents } from "../components/OfficeReplay";
import {
  FIXTURE_AGENTS,
  FIXTURE_EVENTS,
  FIXTURE_PLAN,
} from "../fixtures/contractFixtures";
import {
  teamBuildApi,
  type TeamBuild,
  type PlanTaskProgress,
} from "../api/teamBuildClient";
import { taskCollaborationApi } from "../api/taskCollaborationClient";

afterEach(() => {
  vi.restoreAllMocks();
});

it("replays only contiguous events for one mission and clears present-day activity", () => {
  const [one, two, three, four] = FIXTURE_EVENTS;
  const { history, gap } = historyFor(
    [four, one, one, { ...three, run_id: "other" }, two],
    one.run_id,
  );
  expect(history).toEqual([one, two]);
  expect(gap).toBe(true);
  const agents = FIXTURE_AGENTS.map((a) => ({
    ...a,
    activity: "future",
    model: "future",
    last_event: four,
  }));
  expect(replayAgents(agents, history)[agents[0].id]).toMatchObject({
    currentActivity: null,
    model: null,
    lastEvent: null,
  });
  const complete = historyFor([three, one, two, three], one.run_id);
  expect(complete.gap).toBe(false);
  expect(replayAgents(agents, complete.history)[agents[0].id]).toMatchObject({
    status: "ACTIVE",
    currentActivity: "outlining",
  });
});

it("compares final file content including reverted additions and restored deletions", () => {
  const same = { path: "same", before: "base", after: "new" };
  const result = compareChanges(
    [
      same,
      { path: "edit", before: "base", after: "now" },
      { path: "empty", before: null, after: "" },
    ],
    [
      same,
      { path: "edit", before: "base", after: "then" },
      { path: "gone", before: null, after: "old" },
      { path: "restored", before: "before", after: null },
    ],
  );
  expect(result.map((r) => r.status)).toEqual([
    "Unchanged",
    "Modified",
    "Added",
    "Deleted",
    "Added",
  ]);
  expect(result[1].before).toBe("then");
  expect(result[4]).toMatchObject({ restored: true, after: "before" });
});

const task = FIXTURE_PLAN.tasks[0];
const progress: PlanTaskProgress = {
  plan_id: FIXTURE_PLAN.id,
  build_id: "latest",
  build_state: "REVIEW",
  tasks: [
    {
      task_id: task.id,
      criteria: [
        { index: 0, revision: 0, status: "PROPOSED", files: ["file.ts"] },
      ],
    },
  ],
};
function desk() {
  vi.spyOn(teamBuildApi, "get").mockImplementation(
    async (id) =>
      ({
        id,
        plan_id: FIXTURE_PLAN.id,
        state: "REVIEW",
        base_commit: id,
        previous_build_id: "previous",
        changes: [{ path: "file.ts", before: "a\nb\nc", after: "d\nb\ne" }],
      }) as TeamBuild,
  );
  render(
    <MemoryRouter>
      <ReviewDesk
        savedDraft={{ current: { buildId: "", text: "", task: "" } }}
        plan={FIXTURE_PLAN}
        progress={progress}
        canReview={false}
        onReview={vi.fn()}
      />
    </MemoryRouter>,
  );
}
it("keeps member access read-only for decisions and rejects comparisons across bases", async () => {
  desk();
  expect(await screen.findByLabelText("Source changes")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Verify" })).toBeNull();
  fireEvent.change(screen.getByLabelText("Compare with"), {
    target: { value: "previous" },
  });
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Repository base changed",
  );
  expect(screen.queryByLabelText("Source changes")).toBeNull();
});
it("preserves feedback and reuses the submission key after an uncertain response", async () => {
  const comment = vi
    .spyOn(taskCollaborationApi, "comment")
    .mockRejectedValue(new Error());
  desk();
  fireEvent.click(await screen.findByText("Add to feedback"));
  const post = screen.getByText("Post to task");
  fireEvent.click(post);
  await screen.findByText(/Your draft is still here/);
  expect(screen.getByLabelText("Task feedback")).toHaveValue("file.ts — ");
  fireEvent.click(post);
  await waitFor(() => expect(comment).toHaveBeenCalledTimes(2));
  expect(comment.mock.calls[0]).toEqual(comment.mock.calls[1]);
});
