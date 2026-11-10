import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";
import { LandingPage } from "../pages/LandingPage";

it("switches artwork and destination through keyboard-accessible preview tabs", () => {
  render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );
  const office = screen.getByRole("tab", { name: "Office" });
  expect(office).toHaveAttribute("aria-selected", "true");
  fireEvent.click(screen.getByRole("tab", { name: "Chat" }));
  expect(screen.getByRole("link", { name: "Open chat" })).toHaveAttribute(
    "href",
    "/app/chat",
  );
  expect(screen.getByRole("img", { name: /Cobalt telephone/ })).toHaveAttribute(
    "src",
    "/assets/studio/chat-telephone.webp",
  );
  fireEvent.keyDown(screen.getByRole("tab", { name: "Chat" }), {
    key: "ArrowRight",
  });
  expect(screen.getByRole("tab", { name: "Build" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.getByRole("tab", { name: "Build" })).toHaveFocus();
  expect(screen.getByRole("link", { name: "Open build" })).toHaveAttribute(
    "href",
    "/app/build",
  );
  fireEvent.keyDown(screen.getByRole("tab", { name: "Build" }), { key: "End" });
  expect(screen.getByRole("tab", { name: "Projects" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  fireEvent.keyDown(screen.getByRole("tab", { name: "Projects" }), {
    key: "Home",
  });
  expect(office).toHaveAttribute("aria-selected", "true");
  expect(office).toHaveFocus();
});
