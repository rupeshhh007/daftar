import React, {
  useEffect,
  useRef,
  useState,
  useCallback,
  useImperativeHandle,
} from "react";
import { OfficeScene } from "../OfficeScene";
import { AccessibleOfficeFallback } from "./AccessibleOfficeFallback";
import type { OfficeCanvasProps, OfficeCanvasHandle } from "../types";

export const OfficeCanvas = React.forwardRef<
  OfficeCanvasHandle,
  OfficeCanvasProps
>((props, ref) => {
  const {
    agents,
    selectedAgentId,
    onSelectAgent,
    reducedMotion = false,
    isApprovalPending = false,
    className = "",
    onCameraChange,
    onAgentPositionsChange,
  } = props;

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<OfficeScene | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      setCameraPosition: (worldX: number, worldY: number) => {
        sceneRef.current?.setCameraPosition(worldX, worldY);
      },
      resetCamera: () => {
        sceneRef.current?.resetCamera();
      },
      focusOnAgent: (agentId: string) => {
        sceneRef.current?.focusOnAgent(agentId);
      },
      getCameraState: () => {
        return sceneRef.current?.getCameraState() ?? null;
      },
    }),
    [],
  );

  const [hasWebGL] = useState<boolean>(() => {
    if (typeof document === "undefined") return false;
    try {
      const c1 = document.createElement("canvas");
      const gl =
        c1.getContext("webgl2") ||
        c1.getContext("webgl") ||
        c1.getContext("experimental-webgl");
      const c2 = document.createElement("canvas");
      const ctx2d = c2.getContext("2d");
      return !!(gl && ctx2d);
    } catch {
      return false;
    }
  });
  const [initFailed, setInitFailed] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<"canvas" | "accessible">("canvas");

  const latestPropsRef = useRef({ agents, selectedAgentId, isApprovalPending });
  latestPropsRef.current = { agents, selectedAgentId, isApprovalPending };

  // Initialize Scene
  useEffect(() => {
    if (!hasWebGL || viewMode === "accessible") return;
    const container = containerRef.current;
    const mount = canvasMountRef.current;
    if (!container || !mount) return;

    // Each effect owns its canvas: an async Pixi init from a StrictMode remount
    // must never render into the next scene's WebGL context.
    const canvas = document.createElement("canvas");
    canvas.className =
      "w-full h-full block cursor-grab active:cursor-grabbing outline-none";
    canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", "Interactive 2D Pixel-Art Office");
    mount.appendChild(canvas);
    let cancelled = false;

    let scene: OfficeScene | null = null;

    const width =
      container.clientWidth ||
      (typeof window !== "undefined" ? window.innerWidth : 800);
    const height =
      container.clientHeight ||
      (typeof window !== "undefined" ? window.innerHeight - 50 : 600);

    scene = new OfficeScene({
      canvas,
      width,
      height,
      reducedMotion,
      onSelectAgent,
      onCameraChange,
      onAgentPositionsChange,
    });

    sceneRef.current = scene;

    scene
      .init()
      .then(() => {
        if (!cancelled && scene) {
          const w = container.clientWidth || width;
          const h = container.clientHeight || height;
          if (w > 0 && h > 0) {
            scene.resize(w, h);
          }
          const { agents, selectedAgentId, isApprovalPending } =
            latestPropsRef.current;
          scene.updateAgents(agents, selectedAgentId, isApprovalPending);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.error("Failed to initialize PixiJS Office scene:", err);
          setInitFailed(true);
        }
      });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.contentBoxSize) {
            const w = entry.contentRect.width;
            const h = entry.contentRect.height;
            if (!cancelled && w > 0 && h > 0 && scene) {
              scene.resize(w, h);
            }
          }
        }
      });
      resizeObserver.observe(container);
    }

    return () => {
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      cancelled = true;
      scene?.destroy();
      canvas.remove();
      if (sceneRef.current === scene) sceneRef.current = null;
    };
  }, [hasWebGL, viewMode]);

  // Propagate state changes to active scene
  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.updateAgents(agents, selectedAgentId, isApprovalPending);
    }
  }, [agents, selectedAgentId, isApprovalPending]);

  // Reduced motion toggle
  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.setReducedMotion(reducedMotion);
    }
  }, [reducedMotion]);

  const handleResetCamera = useCallback(() => {
    if (sceneRef.current) {
      sceneRef.current.resetCamera();
    }
  }, []);

  if (!hasWebGL || initFailed || viewMode === "accessible") {
    return (
      <div className={`relative w-full h-full ${className}`}>
        <AccessibleOfficeFallback {...props} />
        {hasWebGL && !initFailed && (
          <button
            type="button"
            onClick={() => setViewMode("canvas")}
            className="absolute top-4 right-4 z-20 px-3 py-1.5 text-xs font-mono font-medium rounded-lg bg-graphite-800 hover:bg-graphite-700 text-offwhite border border-graphite-600 transition-colors"
          >
            Switch to 2D Pixel Canvas
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full min-h-[300px] overflow-hidden bg-graphite-950 select-none ${className}`}
    >
      <div ref={canvasMountRef} className="absolute inset-0" />

      {/* Floating HUD Controls */}
      <div className="absolute bottom-4 right-4 z-10 flex items-center gap-2">
        <button
          type="button"
          onClick={handleResetCamera}
          title="Reset Camera View (R)"
          className="px-2.5 py-1.5 bg-graphite-900/90 hover:bg-graphite-800 border border-graphite-700 text-offwhite-dim hover:text-offwhite text-xs font-mono rounded-md shadow-lg backdrop-blur transition-colors"
        >
          Reset View
        </button>

        <button
          type="button"
          onClick={() => setViewMode("accessible")}
          title="Switch to Accessible List View"
          className="px-2.5 py-1.5 bg-graphite-900/90 hover:bg-graphite-800 border border-graphite-700 text-offwhite-dim hover:text-offwhite text-xs font-mono rounded-md shadow-lg backdrop-blur transition-colors"
        >
          Grid View
        </button>
      </div>
    </div>
  );
});

OfficeCanvas.displayName = "OfficeCanvas";
