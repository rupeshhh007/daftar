import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Link } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { AppShell } from "../components/AppShell";

vi.mock("../components/ProjectSidebar", () => ({ ProjectSidebar: () => <Link to="/app/team">Team</Link> }));
vi.mock("../components/CommandPalette", () => ({ CommandPalette: () => null }));
vi.mock("../components/ToastStack", () => ({ ToastStack: () => null }));

it("opens modal navigation, supports Escape and restores the opener's focus", () => {
  render(<MemoryRouter><AppShell><button>Page action</button></AppShell></MemoryRouter>);
  const opener = screen.getByRole("button", { name: "Open navigation menu" });
  opener.focus();
  fireEvent.click(opener);
  const dialog = screen.getByRole("dialog", { name: "Navigation" });
  expect(dialog).toHaveAttribute("open");
  expect(screen.getByRole("button", { name: "Close menu" })).toHaveFocus();
  fireEvent(dialog, new Event("cancel", { cancelable: true }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
});

it("closes the mobile menu after navigation", () => {
  render(<MemoryRouter><AppShell>Project</AppShell></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Open navigation menu" }));
  const dialog = screen.getByRole("dialog", { name: "Navigation" });
  fireEvent.click(dialog.querySelector("a")!);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
