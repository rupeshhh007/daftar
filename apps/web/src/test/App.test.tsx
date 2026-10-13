import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import App from "../App";

describe("Daftar App Navigation", () => {
  it("renders landing page with product philosophy and surface explanation", () => {
    window.history.pushState({}, "Landing", "/");
    render(<App />);

    expect(screen.getByText(/The autonomous AI engineering office/i)).toBeInTheDocument();
    expect(screen.getByText(/Experience A — Developer Command Center/i)).toBeInTheDocument();
    expect(screen.getByText(/Experience B — Living 2D Pixel Office/i)).toBeInTheDocument();
    expect(screen.getByText(/Truth In Engineering/i)).toBeInTheDocument();
  });

  it("renders projects workspace selection route at /app", async () => {
    window.history.pushState({}, "Projects", "/app");
    render(<App />);

    expect(screen.getByText(/Daftar Workspaces/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /New Project/i })).toBeInTheDocument();
  });
});
