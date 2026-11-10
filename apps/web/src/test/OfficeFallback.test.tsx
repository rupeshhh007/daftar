import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AccessibleOfficeFallback } from "../../../../packages/office-scene/src/components/AccessibleOfficeFallback";
import { OfficeEventAdapter } from "../../../../packages/office-scene/src/adapter/OfficeEventAdapter";
import { FIXTURE_AGENTS } from "../fixtures/contractFixtures";

it("shows each person once and keeps selection usable without WebGL", () => {
  const agents = OfficeEventAdapter.reconcileFromSnapshot(FIXTURE_AGENTS, null);
  const engineer = Object.values(agents).find(agent => agent.role === "ENGINEER")!;
  engineer.status = "WAITING_FOR_APPROVAL";
  engineer.currentActivity = "Patch ready for review";
  const select = vi.fn();
  render(<AccessibleOfficeFallback agents={agents} onSelectAgent={select} />);
  expect(screen.getAllByRole("button")).toHaveLength(4);
  const button = screen.getByRole("button", { name: /Engineer Patch ready for review Waiting for approval/ });
  fireEvent.click(button);
  expect(select).toHaveBeenCalledWith(engineer.id);
  expect(screen.queryByText("WAITING_FOR_APPROVAL")).not.toBeInTheDocument();
});
it("provides an empty state without animated work or duplicate locations", () => {
  render(<AccessibleOfficeFallback agents={{}} />);
  expect(screen.getByText("No agents available")).toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});
