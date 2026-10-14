import React from "react";
import { X } from "lucide-react";

interface OfficeMiniMapProps {
  onClose?: () => void;
}

export const OfficeMiniMap: React.FC<OfficeMiniMapProps> = ({ onClose }) => {
  return (
    <div className="border border-[#282e42] bg-[#0c0e14] rounded-lg p-3 space-y-2 font-sans select-none shadow-xl">
      <div className="flex items-center justify-between pb-1.5 border-b border-[#1e2333]">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#edebe6]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#d2f832]" />
          <span>Office Map</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-[#5a627a] hover:text-white transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Blueprint Mini-Map Canvas matching Reference 03 */}
      <div className="relative w-full h-32 bg-[#121520] border border-[#222738] rounded overflow-hidden">
        <svg
          viewBox="0 0 240 140"
          className="w-full h-full block"
          style={{ shapeRendering: "crispEdges" }}
        >
          {/* Blueprint grid lines */}
          <g stroke="#1a2030" strokeWidth="0.5">
            <line x1="0" y1="20" x2="240" y2="20" />
            <line x1="0" y1="40" x2="240" y2="40" />
            <line x1="0" y1="60" x2="240" y2="60" />
            <line x1="0" y1="80" x2="240" y2="80" />
            <line x1="0" y1="100" x2="240" y2="100" />
            <line x1="0" y1="120" x2="240" y2="120" />

            <line x1="40" y1="0" x2="40" y2="140" />
            <line x1="80" y1="0" x2="80" y2="140" />
            <line x1="120" y1="0" x2="120" y2="140" />
            <line x1="160" y1="0" x2="160" y2="140" />
            <line x1="200" y1="0" x2="200" y2="140" />
          </g>

          {/* Rooms outlines */}
          {/* Main central office hall */}
          <rect x="50" y="25" width="140" height="90" fill="#181d2c" stroke="#2c354d" strokeWidth="1" />
          {/* West conference room */}
          <rect x="10" y="30" width="35" height="50" fill="#161a27" stroke="#2c354d" strokeWidth="1" />
          {/* West balcony */}
          <rect x="5" y="85" width="40" height="30" fill="#141724" stroke="#2c354d" strokeWidth="1" strokeDasharray="2 2" />
          {/* East breakroom */}
          <rect x="195" y="30" width="35" height="85" fill="#161a27" stroke="#2c354d" strokeWidth="1" />

          {/* Central collaboration table outline */}
          <rect x="105" y="55" width="30" height="24" rx="2" fill="#232b3f" stroke="#3b4869" strokeWidth="1" />

          {/* Glowing Agent Dots */}
          {/* Manager (Top) */}
          <circle cx="120" cy="50" r="2.5" fill="#22c55e" />
          {/* PM (Left) */}
          <circle cx="100" cy="67" r="2.5" fill="#22c55e" />
          {/* Engineer (Right) */}
          <circle cx="140" cy="67" r="2.5" fill="#38bdf8" />
          {/* Reviewer (Bottom) */}
          <circle cx="120" cy="85" r="2.5" fill="#c084fc" />

          {/* Bright Green Viewport Box matching Reference 03 */}
          <rect
            x="85"
            y="35"
            width="75"
            height="65"
            fill="none"
            stroke="#d2f832"
            strokeWidth="1.5"
            rx="2"
          />
        </svg>

        {/* Viewport label */}
        <div className="absolute bottom-1 right-1.5 text-[9px] font-mono text-[#d2f832]/80">
          Viewport: 1.0x
        </div>
      </div>
    </div>
  );
};
