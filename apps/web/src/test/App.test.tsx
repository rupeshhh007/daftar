import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import App from "../App";

describe("Daftar App Navigation", () => {
  it("renders redesigned landing page with editorial philosophy and truth-in-engineering standards", () => {
    window.history.pushState({}, "Landing", "/");
    render(<App />);

    expect(screen.getByText(/Good ideas/i)).toBeInTheDocument();
    expect(screen.getByText(/whole team\./i)).toBeInTheDocument();
    expect(screen.getByText(/Truth In Engineering/i)).toBeInTheDocument();
    expect(screen.getByText(/OPEN WORKSPACE →/i)).toBeInTheDocument();
  });

  it("renders projects workspace selection route at /app", async () => {
    window.history.pushState({}, "Projects", "/app");
    render(<App />);

    expect(screen.getByRole("heading", { name: /Projects/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /New Project/i })).toBeInTheDocument();
  });
});
