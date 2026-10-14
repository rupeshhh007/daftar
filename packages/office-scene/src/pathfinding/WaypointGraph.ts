export interface Point {
  x: number;
  y: number;
}

export interface WaypointNode {
  id: string;
  x: number;
  y: number;
  neighbors: string[];
}

export class WaypointGraph {
  private static defaultInstance: WaypointGraph | null = null;
  private nodes: Map<string, WaypointNode> = new Map();

  public static getInstance(): WaypointGraph {
    if (!WaypointGraph.defaultInstance) {
      WaypointGraph.defaultInstance = new WaypointGraph();
    }
    return WaypointGraph.defaultInstance;
  }

  public static findPath(from: Point, to: Point): Point[] {
    return WaypointGraph.getInstance().findPath(from, to);
  }

  constructor() {
    this.buildGraph();
  }

  private buildGraph(): void {
    const waypoints: Array<{ id: string; x: number; y: number; neighbors: string[] }> = [
      {
        id: "SOFA_WAITING",
        x: 495,
        y: 110,
        neighbors: ["CORRIDOR_NORTH"],
      },
      {
        id: "CORRIDOR_NORTH",
        x: 495,
        y: 165,
        neighbors: ["SOFA_WAITING", "CORRIDOR_NORTH_WEST", "CORRIDOR_NORTH_EAST", "TABLE_NORTH"],
      },
      {
        id: "CORRIDOR_NORTH_WEST",
        x: 320,
        y: 165,
        neighbors: ["CORRIDOR_NORTH", "CORRIDOR_WEST"],
      },
      {
        id: "CORRIDOR_NORTH_EAST",
        x: 690,
        y: 165,
        neighbors: ["CORRIDOR_NORTH", "CORRIDOR_EAST"],
      },
      {
        id: "TABLE_NORTH",
        x: 495,
        y: 220,
        neighbors: ["CORRIDOR_NORTH"],
      },
      {
        id: "CORRIDOR_WEST",
        x: 320,
        y: 290,
        neighbors: ["CORRIDOR_NORTH_WEST", "TABLE_WEST", "CORRIDOR_SOUTH_WEST"],
      },
      {
        id: "TABLE_WEST",
        x: 375,
        y: 290,
        neighbors: ["CORRIDOR_WEST"],
      },
      {
        id: "CORRIDOR_EAST",
        x: 690,
        y: 290,
        neighbors: ["CORRIDOR_NORTH_EAST", "TABLE_EAST", "CORRIDOR_SOUTH_EAST"],
      },
      {
        id: "TABLE_EAST",
        x: 645,
        y: 290,
        neighbors: ["CORRIDOR_EAST"],
      },
      {
        id: "TABLE_SOUTH",
        x: 495,
        y: 395,
        neighbors: ["CORRIDOR_SOUTH"],
      },
      {
        id: "CORRIDOR_SOUTH_WEST",
        x: 320,
        y: 440,
        neighbors: ["CORRIDOR_WEST", "CORRIDOR_SOUTH", "REFRESHMENT_BAR"],
      },
      {
        id: "CORRIDOR_SOUTH",
        x: 495,
        y: 440,
        neighbors: ["CORRIDOR_SOUTH_WEST", "TABLE_SOUTH", "CORRIDOR_SOUTH_EAST"],
      },
      {
        id: "CORRIDOR_SOUTH_EAST",
        x: 690,
        y: 440,
        neighbors: ["CORRIDOR_EAST", "CORRIDOR_SOUTH", "BENCH_WORKSTATION"],
      },
      {
        id: "BENCH_WORKSTATION",
        x: 740,
        y: 460,
        neighbors: ["CORRIDOR_SOUTH_EAST"],
      },
      {
        id: "REFRESHMENT_BAR",
        x: 200,
        y: 440,
        neighbors: ["CORRIDOR_SOUTH_WEST"],
      },
    ];

    for (const wp of waypoints) {
      this.nodes.set(wp.id, wp);
    }
  }

  public findNearestNode(point: Point): WaypointNode | null {
    let bestNode: WaypointNode | null = this.nodes.get("CORRIDOR_NORTH") || null;
    let bestDist = Infinity;

    for (const node of this.nodes.values()) {
      const d = Math.hypot(node.x - point.x, node.y - point.y);
      if (d < bestDist) {
        bestDist = d;
        bestNode = node;
      }
    }
    return bestNode;
  }

  public findExactOrNearest(point: Point, threshold: number = 25): WaypointNode | null {
    for (const node of this.nodes.values()) {
      if (Math.hypot(node.x - point.x, node.y - point.y) <= threshold) {
        return node;
      }
    }
    return this.findNearestNode(point);
  }

  public findPath(from: Point, to: Point): Point[] {
    // If start and target are very close, return directly to target
    if (Math.hypot(from.x - to.x, from.y - to.y) <= 12) {
      return [{ ...to }];
    }

    const startNode = this.findExactOrNearest(from);
    const endNode = this.findExactOrNearest(to);

    if (!startNode || !endNode) {
      return [{ x: from.x, y: from.y }];
    }

    // If both resolve to the same node
    if (startNode.id === endNode.id) {
      return [{ ...to }];
    }

    // Dijkstra / BFS search
    const queue: string[] = [startNode.id];
    const visited = new Set<string>([startNode.id]);
    const parent = new Map<string, string>();

    let reached = false;
    while (queue.length > 0) {
      const currentId = queue.shift()!;
      if (currentId === endNode.id) {
        reached = true;
        break;
      }

      const node = this.nodes.get(currentId);
      if (!node) continue;

      for (const neighborId of node.neighbors) {
        if (!visited.has(neighborId)) {
          visited.add(neighborId);
          parent.set(neighborId, currentId);
          queue.push(neighborId);
        }
      }
    }

    if (!reached) {
      // Safe fallback: stay at current position to avoid cutting directly through obstacles
      return [{ x: from.x, y: from.y }];
    }

    // Reconstruct path
    const pathNodes: Point[] = [];
    let curr: string | undefined = endNode.id;
    while (curr) {
      const n = this.nodes.get(curr);
      if (n) {
        pathNodes.unshift({ x: n.x, y: n.y });
      }
      curr = parent.get(curr);
    }

    // Add exact target at end if distinct from last node
    const last = pathNodes[pathNodes.length - 1];
    if (Math.hypot(last.x - to.x, last.y - to.y) > 4) {
      pathNodes.push({ ...to });
    }

    return pathNodes;
  }
}
