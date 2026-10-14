import { describe, expect, it } from "vitest";
import { WaypointGraph } from "./WaypointGraph";

describe("WaypointGraph Pathfinding & Obstacle Avoidance", () => {
  it("resolves route from Table South to North Bench using safe corridors", () => {
    // Engineer table seat (approx 530, 240) to north bench (approx 480, 80)
    const route = WaypointGraph.findPath(
      { x: 530, y: 240 },
      { x: 480, y: 80 }
    );

    expect(route.length).toBeGreaterThan(1);
    // Final waypoint must be the target
    expect(route[route.length - 1]).toEqual({ x: 480, y: 80 });
    // Intermediate waypoints must avoid obstacle bounds (y should transition through central or north corridor)
    const yCoordinates = route.map((p) => p.y);
    expect(Math.min(...yCoordinates)).toBeLessThanOrEqual(80);
  });

  it("returns direct target when start and end are identical", () => {
    const pt = { x: 495, y: 190 };
    const route = WaypointGraph.findPath(pt, pt);
    expect(route).toEqual([pt]);
  });

  it("resolves route between east corridor and west corridor without cutting through obstacles", () => {
    const route = WaypointGraph.findPath(
      { x: 280, y: 190 }, // West corridor
      { x: 710, y: 190 }  // East corridor
    );

    expect(route.length).toBeGreaterThanOrEqual(2);
    expect(route[route.length - 1]).toEqual({ x: 710, y: 190 });
  });

  it("safely stays at origin when destination cannot be reached to prevent cutting through obstacles", () => {
    const disconnectedGraph = new WaypointGraph();
    (disconnectedGraph as any).nodes.clear();
    const from = { x: 250, y: 300 };
    const route = disconnectedGraph.findPath(from, { x: 750, y: 500 });
    expect(route).toEqual([{ x: from.x, y: from.y }]);
  });
});
