import React, { useId } from "react";
import { ChevronDown, Code2 } from "lucide-react";
import type { PlanResponse } from "../types";

export interface PlanSummaryProps {
  plan: PlanResponse;
}

export const PlanSummary: React.FC<PlanSummaryProps> = ({ plan }) => {
  const id = useId();
  return (
    <article className="plan-manuscript" aria-label="Plan summary">
      <div className="plan-version">
        <span>v{plan.version}</span>
        <time dateTime={plan.created_at}>
          {new Date(plan.created_at).toLocaleDateString(undefined, {
            day: "numeric",
            month: "short",
          })}
        </time>
      </div>
      <p className="plan-summary-text">{plan.summary}</p>
      <details className="plan-spec">
        <summary aria-controls={id}>
          <Code2 size={16} />
          Specification
          <ChevronDown size={16} />
        </summary>
        <div id={id}>
          <pre aria-label="Plan specification">
            {JSON.stringify(plan.structured_spec, null, 2)}
          </pre>
        </div>
      </details>
    </article>
  );
};
