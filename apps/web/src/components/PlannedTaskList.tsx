import React from "react";
import { CheckSquare, ListOrdered } from "lucide-react";
import type { PlanTaskResponse } from "../types";
import { StatusBadge } from "./StatusBadge";

export interface PlannedTaskListProps {
  tasks: PlanTaskResponse[];
}

export const PlannedTaskList: React.FC<PlannedTaskListProps> = ({ tasks }) => {
  if (tasks.length === 0) {
    return (
      <div className="bg-graphite-900 border border-graphite-750 rounded-xl p-6 text-center text-xs text-offwhite-subtle">
        No planned tasks generated yet.
      </div>
    );
  }

  return (
    <div className="bg-graphite-900 border border-graphite-750 rounded-xl p-5 shadow-sm space-y-3">
      <div className="flex items-center justify-between pb-3 border-b border-graphite-750">
        <div className="flex items-center gap-2">
          <ListOrdered className="w-4 h-4 text-accent-lime" />
          <h3 className="text-sm font-semibold text-offwhite">Structured Engineering Tasks</h3>
        </div>
        <span className="text-xs font-mono text-offwhite-subtle">
          {tasks.length} Decomposed Task{tasks.length === 1 ? "" : "s"}
        </span>
      </div>

      <div className="space-y-3">
        {tasks.map((task) => (
          <div
            key={task.id}
            className="p-4 rounded-lg bg-graphite-850 border border-graphite-750 hover:border-graphite-700 transition-colors"
          >
            <div className="flex items-start justify-between gap-3 mb-2">
              <div className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-md bg-graphite-750 border border-graphite-700 text-offwhite font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5">
                  {task.ordinal}
                </span>
                <div>
                  <h4 className="text-xs font-semibold text-offwhite leading-snug">
                    {task.title}
                  </h4>
                  <p className="text-xs text-offwhite-muted font-sans mt-1 leading-relaxed">
                    {task.description}
                  </p>
                </div>
              </div>
              <StatusBadge status={task.assignee_role} type="role" size="sm" />
            </div>

            {task.acceptance_criteria && task.acceptance_criteria.length > 0 && (
              <div className="mt-3 pt-2.5 border-t border-graphite-750/70 pl-8">
                <span className="text-[10px] font-mono text-offwhite-subtle uppercase tracking-wider block mb-1.5">
                  Acceptance Criteria
                </span>
                <ul className="space-y-1">
                  {task.acceptance_criteria.map((criteria, i) => (
                    <li
                      key={i}
                      className="text-[11px] text-offwhite-dim flex items-center gap-2 font-mono"
                    >
                      <CheckSquare className="w-3 h-3 text-accent-lime shrink-0" />
                      <span>{criteria}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
