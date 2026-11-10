import React, { useRef } from "react";
import { X } from "lucide-react";
import type { CameraState } from "@daftar/office-scene";
import { useOffice } from "../context/OfficeContext";

interface OfficeMiniMapProps {
  onClose?: () => void;
  onNavigateCamera?: (worldX: number, worldY: number) => void;
  livePositions?: Record<string, { x: number; y: number }>;
  cameraState?: CameraState | null;
}

export const OfficeMiniMap: React.FC<OfficeMiniMapProps> = ({
  onClose,
  onNavigateCamera,
  livePositions,
  cameraState: propCameraState,
}) => {
  const { agentsState, selectedAgentId, selectAgent, cameraState: contextCameraState } = useOffice();
  const cameraState = propCameraState !== undefined ? propCameraState : contextCameraState;
  const svgRef = useRef<SVGSVGElement>(null);

  const sceneW = cameraState?.sceneWidth || 861;
  const sceneH = cameraState?.sceneHeight || 605;
  const mapW = 240;
  const mapH = 168;

  // Viewport calculation from authoritative camera transform
  let viewX = 30;
  let viewY = 20;
  let viewW = 180;
  let viewH = 120;
  let zoomLabel = "1.0x";

  if (cameraState && cameraState.scale > 0) {
    zoomLabel = `${cameraState.scale.toFixed(1)}x`;
    const worldLeft = -cameraState.x / cameraState.scale;
    const worldTop = -cameraState.y / cameraState.scale;
    const worldW = cameraState.viewportWidth / cameraState.scale;
    const worldH = cameraState.viewportHeight / cameraState.scale;

    viewX = Math.max(0, (worldLeft / sceneW) * mapW);
    viewY = Math.max(0, (worldTop / sceneH) * mapH);
    viewW = Math.min(mapW - viewX, (worldW / sceneW) * mapW);
    viewH = Math.min(mapH - viewY, (worldH / sceneH) * mapH);
  }

  const handleMapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current || !onNavigateCamera) return;
    const rect = svgRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const scaleX = mapW / rect.width;
    const scaleY = mapH / rect.height;

    const miniX = clickX * scaleX;
    const miniY = clickY * scaleY;

    const worldX = (miniX / mapW) * sceneW;
    const worldY = (miniY / mapH) * sceneH;

    onNavigateCamera(worldX, worldY);
  };

  return (
    <div className="border border-studio-line bg-studio-paper rounded-lg p-3 space-y-2 font-sans select-none shadow-xl">
      <div className="flex items-center justify-between pb-1.5 border-b border-studio-line">
        <div className="flex items-center gap-1.5 text-xs font-bold text-studio-ink">
          <span className="w-1.5 h-1.5 rounded-full bg-studio-yellow" />
          <span>Office map</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-studio-muted hover:text-studio-ink transition-colors p-0.5"
            title="Close mini-map"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Blueprint Mini-Map Canvas bound to live room coordinates */}
      <div className="relative w-full h-36 bg-studio-paper border border-studio-line rounded overflow-hidden">
        <svg
          ref={svgRef}
          data-testid="minimap-svg"
          viewBox={`0 0 ${mapW} ${mapH}`}
          onClick={handleMapClick}
          className="w-full h-full block cursor-pointer"
          style={{ shapeRendering: "crispEdges" }}
        >
          {/* Subtle architectural grid */}
          <g stroke="#bab7a4" strokeWidth="0.5">
            <line x1="0" y1="28" x2={mapW} y2="28" />
            <line x1="0" y1="56" x2={mapW} y2="56" />
            <line x1="0" y1="84" x2={mapW} y2="84" />
            <line x1="0" y1="112" x2={mapW} y2="112" />
            <line x1="0" y1="140" x2={mapW} y2="140" />

            <line x1="48" y1="0" x2="48" y2={mapH} />
            <line x1="96" y1="0" x2="96" y2={mapH} />
            <line x1="144" y1="0" x2="144" y2={mapH} />
            <line x1="192" y1="0" x2="192" y2={mapH} />
          </g>

          {/* Room Zones */}
          {/* Main central office hall floor */}
          <rect x="25" y="16" width="190" height="136" fill="#141824" stroke="#252d40" strokeWidth="1" />
          {/* Lounge area (North) */}
          <rect x="80" y="20" width="80" height="26" fill="#1b2030" stroke="#313b54" strokeWidth="0.75" />
          {/* Central collaboration table */}
          <rect x="94" y="60" width="52" height="42" rx="3" fill="#242c3e" stroke="#3e4c6c" strokeWidth="1" />
          {/* High-tech workstation bench (South-East) */}
          <rect x="195" y="118" width="22" height="18" rx="2" fill="#1a2233" stroke="#303d58" strokeWidth="0.75" />
          {/* Breakroom (South-West) */}
          <rect x="30" y="112" width="28" height="24" rx="2" fill="#181e2b" stroke="#2c384e" strokeWidth="0.75" />

          {/* Dynamic Agent Presence Dots derived from actual live positions */}
          {Object.values(agentsState).map((agent) => {
            const livePos = livePositions?.[agent.id];
            const posX = livePos?.x ?? agent.currentPosition?.x ?? agent.targetPosition.x;
            const posY = livePos?.y ?? agent.currentPosition?.y ?? agent.targetPosition.y;
            const mx = Math.max(6, Math.min(mapW - 6, (posX / sceneW) * mapW));
            const my = Math.max(6, Math.min(mapH - 6, (posY / sceneH) * mapH));
            const isSelected = selectedAgentId === agent.id;

            let color = "#22c55e"; // Manager
            if (agent.role === "PRODUCT_MANAGER") color = "#38bdf8";
            else if (agent.role === "ENGINEER") color = "#d2f832";
            else if (agent.role === "REVIEWER") color = "#c084fc";

            return (
              <g
                key={agent.id}
                onClick={(e) => {
                  e.stopPropagation();
                  selectAgent(agent.id);
                  if (onNavigateCamera) {
                    onNavigateCamera(posX, posY);
                  }
                }}
                className="cursor-pointer"
              >
                {isSelected && (
                  <circle
                    cx={mx}
                    cy={my}
                    r={6.5}
                    fill="none"
                    stroke="#d2f832"
                    strokeWidth={1.5}
                    opacity={0.8}
                  />
                )}
                <circle
                  data-role={agent.role}
                  data-agent-id={agent.id}
                  cx={mx}
                  cy={my}
                  r={isSelected ? 4 : 3}
                  fill={color}
                  stroke="#f5f1df"
                  strokeWidth={1}
                />
              </g>
            );
          })}

          {/* Active Camera Viewport Box (synchronously tracks pan and zoom) */}
          <rect
            data-testid="minimap-camera-viewport"
            x={viewX}
            y={viewY}
            width={Math.max(16, viewW)}
            height={Math.max(14, viewH)}
            fill="none"
            stroke="#d2f832"
            strokeWidth={1.5}
            rx={2}
            className="transition-all duration-75"
          />
        </svg>

        {/* Live Viewport & Coordinates Info */}
        <div className="absolute bottom-1 right-2 text-[9px] font-mono text-studio-blue font-semibold bg-studio-paper/80 px-1.5 py-0.5 rounded border border-studio-line/60">
          Viewport: {zoomLabel}
        </div>
      </div>
    </div>
  );
};
