import React, { useState } from "react";
import { FileText, Code2, ChevronDown, ChevronRight } from "lucide-react";
import type { PlanResponse } from "../types";

export interface PlanSummaryProps {
  plan: PlanResponse;
}

export const PlanSummary: React.FC<PlanSummaryProps> = ({ plan }) => {
  const [showJson, setShowJson] = useState(false);

  return (
    <div className="bg-graphite-900 border border-graphite-750 rounded-xl p-5 shadow-sm space-y-3">
      <div className="flex items-center justify-between pb-3 border-b border-graphite-750">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-accent-lime" />
          <h3 className="text-sm font-semibold text-offwhite">Architectural Plan Specification</h3>
        </div>
        <span className="px-2 py-0.5 rounded bg-accent-lime/10 text-accent-lime font-mono text-[11px] font-semibold border border-accent-lime/20">
          Version {plan.version}
        </span>
      </div>

      <div className="p-4 rounded-lg bg-graphite-850 border border-graphite-750">
        <p className="text-xs text-offwhite-dim font-sans leading-relaxed">
          {plan.summary}
        </p>

        <div className="mt-3 pt-3 border-t border-graphite-750/70 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowJson((prev) => !prev)}
            className="flex items-center gap-1.5 text-[11px] font-mono text-offwhite-subtle hover:text-offwhite transition-colors"
          >
            <Code2 className="w-3.5 h-3.5 text-accent-lime" />
            <span>Structured Spec JSON</span>
            {showJson ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          </button>

          <span className="text-[10px] font-mono text-offwhite-faint">
            Created: {new Date(plan.created_at).toLocaleString()}
          </span>
        </div>

        {showJson && (
          <div className="mt-3 p-3 rounded bg-graphite-950 border border-graphite-800 overflow-x-auto">
            <pre className="text-[11px] font-mono text-offwhite-muted leading-relaxed">
              {JSON.stringify(plan.structured_spec, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
