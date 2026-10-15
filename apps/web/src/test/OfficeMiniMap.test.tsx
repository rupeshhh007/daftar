import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { OfficeMiniMap } from "../components/OfficeMiniMap";
import { OfficeProvider } from "../context/OfficeContext";
import { ProjectProvider } from "../context/ProjectContext";

describe("OfficeMiniMap — Live Tracking & Navigation", () => {
  it("renders the real-time mini-map canvas and room zones", () => {
    render(
      <ProjectProvider>
        <OfficeProvider>
          <OfficeMiniMap />
        </OfficeProvider>
      </ProjectProvider>
    );

    expect(screen.getByText(/Office Map \(Real-Time\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Viewport:/i)).toBeInTheDocument();
  });

  it("invokes onNavigateCamera with accurate world coordinates on click-to-pan", () => {
    const handleNavigate = vi.fn();

    const { container } = render(
      <ProjectProvider>
        <OfficeProvider>
          <OfficeMiniMap onNavigateCamera={handleNavigate} />
        </OfficeProvider>
      </ProjectProvider>
    );

    const svg = container.querySelector("svg");
    expect(svg).toBeInTheDocument();

    // Mock getBoundingClientRect
    if (svg) {
      vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({
        left: 0,
        top: 0,
        width: 240,
        height: 168,
        right: 240,
        bottom: 168,
        x: 0,
        y: 0,
        toJSON: () => {},
      } as DOMRect);

      // Click at center (120, 84)
      fireEvent.click(svg, { clientX: 120, clientY: 84 });

      expect(handleNavigate).toHaveBeenCalledTimes(1);
      const [worldX, worldY] = handleNavigate.mock.calls[0];
      // Map center (120/240 * 861 = 430.5, 84/168 * 605 = 302.5)
      expect(worldX).toBeCloseTo(430.5, 0);
      expect(worldY).toBeCloseTo(302.5, 0);
    }
  });

  it("updates agent dot coordinates when livePositions prop is supplied during movement", async () => {
    window.history.pushState({}, "Office", "/app/projects/10000000-0000-4000-8000-000000000001/office?preview=true");

    const { rerender, container } = render(
      <ProjectProvider>
        <OfficeProvider>
          <OfficeMiniMap />
        </OfficeProvider>
      </ProjectProvider>
    );

    // Initial render circles exist
    const initialCircles = container.querySelectorAll("circle");
    expect(initialCircles.length).toBeGreaterThan(0);

    // Now supply animated livePositions for fixture agents (e.g. agent walked to x=700, y=200)
    const customPositions = {
      "30000000-0000-4000-8000-000000000003": { x: 700, y: 200 },
    };

    rerender(
      <ProjectProvider>
        <OfficeProvider>
          <OfficeMiniMap livePositions={customPositions} />
        </OfficeProvider>
      </ProjectProvider>
    );

    // Agent dots reflect updated positions
    const circlesAfter = container.querySelectorAll("circle");
    expect(circlesAfter.length).toBeGreaterThan(0);

    // Engineer dot should be positioned at (700/861 * 240 = ~195, 200/605 * 168 = ~55.5)
    const movedCircle = Array.from(circlesAfter).find((c) => {
      const cx = parseFloat(c.getAttribute("cx") || "0");
      return Math.abs(cx - (700 / 861) * 240) < 2;
    });
    expect(movedCircle).toBeDefined();
  });
});
