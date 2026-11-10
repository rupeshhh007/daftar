import React from "react";
import { AlertCircle } from "lucide-react";
import { useProjects } from "../context/ProjectContext";

export const FixturePreviewBanner: React.FC = () => {
  const { previewMode, togglePreviewMode, isBackendAvailable } = useProjects();

  if (!previewMode) return null;

  return (
    <div className="workspace-notice fixture-notice">
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-purple-700 shrink-0" />
        <span>Sample data</span>
      </div>

      {isBackendAvailable && (
        <button
          type="button"
          onClick={togglePreviewMode}
          className="px-2.5 py-1 rounded bg-purple-50/60 hover:bg-purple-850 text-purple-100 border border-purple-700/50 text-[11px] font-mono transition-colors shrink-0"
        >
          Exit preview
        </button>
      )}
    </div>
  );
};
