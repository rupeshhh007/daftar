import React from "react";
import { Check, ChevronDown } from "lucide-react";
import type { PlanTaskResponse } from "../types";
import type { CriterionProgress, PlanTaskProgress } from "../api/teamBuildClient";
import { StatusBadge } from "./StatusBadge";

export interface PlannedTaskListProps {
  tasks: PlanTaskResponse[];
  progress?: PlanTaskProgress["tasks"];
  canReview?: boolean;
  onReview?: (task: PlanTaskResponse, criterion: CriterionProgress) => void;
  renderTaskFooter?: (task: PlanTaskResponse) => React.ReactNode;
}

export const PlannedTaskList: React.FC<PlannedTaskListProps> = ({ tasks, progress, canReview, onReview, renderTaskFooter }) => {
  if (!tasks.length) return <p className="subsection-empty">No tasks yet</p>;
  return (
    <section className="task-index" aria-label="Planned tasks">
      {tasks.map((task, taskIndex) => {
        const criteria = progress?.find(item => item.task_id === task.id)?.criteria;
        const verified = criteria?.filter(item => ["VERIFIED", "REVIEWED"].includes(item.status)).length ?? 0;
        return (
        <details key={task.id} className="task-entry" open={taskIndex === 0}>
          <summary>
            <span className="task-ordinal">
              {String(task.ordinal).padStart(2, "0")}
            </span>
            <span>{task.title}</span>
            {progress && <span className="task-completion">{verified}/{task.acceptance_criteria.length} {criteria?.some(item => item.status === "REVIEWED") ? "reviewed" : "verified"}</span>}
            <StatusBadge status={task.assignee_role} type="role" size="sm" />
            <ChevronDown size={17} />
          </summary>
          <div className="task-body">
            <details className="task-scope"><summary>Scope <ChevronDown size={13} /></summary><p>{task.description}</p></details>
            {!!task.acceptance_criteria?.length && (
              <ul aria-label="Acceptance criteria">
                {task.acceptance_criteria.map((criterion, index) => {
                  const result = criteria?.find(item => item.index === index);
                  return <li key={index} className="task-criterion">
                    {result ? <button type="button" role="checkbox" aria-checked={["VERIFIED", "REVIEWED"].includes(result.status)} aria-label={`${["VERIFIED", "REVIEWED"].includes(result.status) ? "Reopen" : "Verify"}: ${criterion}`} disabled={!canReview} onClick={() => onReview?.(task, result)} className="criterion-check">{["VERIFIED", "REVIEWED"].includes(result.status) && <Check size={15} />}</button> : <span className="criterion-square" aria-hidden="true" />}
                    <div><span>{criterion}</span>{result && <>
                      {(result.note || result.files?.length || result.evidence) ? <details className="criterion-details">
                        <summary className={`criterion-status criterion-${result.status.toLowerCase()}`}>{({ UNASSESSED: "Not assessed", PROPOSED: "Proposed", NOT_ADDRESSED: "Not addressed", REVIEWED: "Reviewed by agent", VERIFIED: "Verified by owner" })[result.status]} <ChevronDown size={12} /></summary>
                        <div className="criterion-proof">
                          {result.note && <p>{result.note}</p>}
                          {!!result.files?.length && <ul aria-label="Changed files">{result.files.map(path => <li key={path}><code>{path}</code></li>)}</ul>}
                          {result.evidence && <p className="criterion-evidence">{result.evidence}</p>}
                        </div>
                      </details> : <span className={`criterion-status criterion-${result.status.toLowerCase()}`}>{({ UNASSESSED: "Not assessed", PROPOSED: "Proposed", NOT_ADDRESSED: "Not addressed", REVIEWED: "Reviewed by agent", VERIFIED: "Verified by owner" })[result.status]}</span>}
                    </>}</div>
                  </li>;
                })}
              </ul>
            )}
            {renderTaskFooter?.(task)}
          </div>
        </details>
      ); })}
    </section>
  );
};
