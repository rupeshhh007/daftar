import React from "react";
import { AlertCircle } from "lucide-react";
import { useProjects } from "../context/ProjectContext";

export const FixturePreviewBanner: React.FC = () => {
  const { previewMode, togglePreviewMode, isBackendAvailable } = useProjects();

  if (!previewMode) return null;

  return (
    <div className="w-full bg-purple-950/40 border-b border-purple-800/40 px-4 py-2 flex items-center justify-between text-xs text-purple-200 font-sans">
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-purple-400 shrink-0" />
        <span>
          <strong className="font-semibold text-purple-300">Contract Fixture Preview:</strong>{" "}
          Displaying validated OpenAPI contract fixtures. Agent planning, tasks, and office states reflect Phase A/B mock specifications rather than live model execution.
        </span>
      </div>

      {isBackendAvailable && (
        <button
          type="button"
          onClick={togglePreviewMode}
          className="px-2.5 py-1 rounded bg-purple-900/60 hover:bg-purple-850 text-purple-100 border border-purple-700/50 text-[11px] font-mono transition-colors shrink-0"
        >
          Switch to Live Backend
        </button>
      )}
    </div>
  );
};
