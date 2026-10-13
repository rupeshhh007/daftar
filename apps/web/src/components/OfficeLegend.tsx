import React from "react";
import { OFFICE_ZONES } from "@daftar/office-scene";
import { Info } from "lucide-react";

export const OfficeLegend: React.FC = () => {
  return (
    <div className="bg-graphite-900/90 border border-graphite-750 rounded-xl p-4 shadow-xl backdrop-blur text-xs space-y-3 font-sans">
      <div className="flex items-center gap-2 pb-2 border-b border-graphite-750">
        <Info className="w-3.5 h-3.5 text-accent-lime" />
        <h4 className="font-semibold text-offwhite text-xs">Office Map Legend</h4>
      </div>

      <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
        {Object.values(OFFICE_ZONES).map((z) => (
          <div key={z.id} className="flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: z.accentColor }}
            />
            <span className="text-offwhite-dim truncate">{z.name}</span>
          </div>
        ))}
      </div>

      <div className="pt-2 border-t border-graphite-750 flex items-center justify-between text-[10px] font-mono text-offwhite-subtle">
        <span>Click sprite to inspect</span>
        <span>Drag to pan • Wheel to zoom</span>
      </div>
    </div>
  );
};
