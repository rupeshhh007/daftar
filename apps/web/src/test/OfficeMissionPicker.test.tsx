import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { OfficeMissionPicker } from "../components/OfficeMissionPicker";
import { api } from "../api/client";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";
import type { RunListResponse } from "../types";

const run = FIXTURE_RUN_SNAPSHOT.run;
beforeEach(() => { vi.restoreAllMocks(); vi.spyOn(api, "listRuns").mockResolvedValue({ project_id: run.project_id, items: [run] }); });
it("selects real missions and leaves following live work to an explicit action", async () => {
  const change = vi.fn();
  render(<OfficeMissionPicker projectId={run.project_id} current={run} connected pinned onSelect={change} />);
  await waitFor(() => expect(api.listRuns).toHaveBeenCalledWith(run.project_id));
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Follow active work" }));
  expect(change).toHaveBeenLastCalledWith(null);
  fireEvent.click(screen.getByRole("combobox", { name: "Office mission" }));
  fireEvent.click(screen.getByRole("option", { name: run.title! }));
  expect(change).toHaveBeenLastCalledWith(run.id);
});
it("does not allow offline selection or imply fresh progress", () => {
  render(<OfficeMissionPicker projectId={run.project_id} current={run} connected={false} pinned onSelect={vi.fn()} />);
  expect(screen.getByRole("combobox")).toBeDisabled();
  expect(screen.getByRole("button", { name: "Follow active work" })).toBeDisabled();
  expect(api.listRuns).not.toHaveBeenCalled();
});
it("ignores a previous project's late list response and offers recovery on errors", async () => {
  let resolve!: (value: RunListResponse) => void;
  vi.mocked(api.listRuns).mockImplementationOnce(() => new Promise(value => { resolve = value; })).mockRejectedValueOnce(new Error("Fixture offline"));
  const view = render(<OfficeMissionPicker projectId={run.project_id} current={null} connected pinned={false} onSelect={vi.fn()} />);
  view.rerender(<OfficeMissionPicker projectId="other" current={null} connected pinned={false} onSelect={vi.fn()} />);
  await screen.findByRole("alert");
  await act(async () => resolve({ project_id: run.project_id, items: [run] }));
  expect(screen.queryByText(run.title!)).not.toBeInTheDocument();
  vi.mocked(api.listRuns).mockResolvedValue({ project_id: "other", items: [] });
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
});
