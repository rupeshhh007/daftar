import React from "react";
import { ChevronDown } from "lucide-react";
import type { PlanTaskResponse } from "../types";
import { StatusBadge } from "./StatusBadge";

export interface PlannedTaskListProps {
  tasks: PlanTaskResponse[];
}

export const PlannedTaskList: React.FC<PlannedTaskListProps> = ({ tasks }) => {
  if (!tasks.length) return <p className="subsection-empty">No tasks yet</p>;
  return (
    <section className="task-index" aria-label="Planned tasks">
      {tasks.map((task) => (
        <details key={task.id} className="task-entry" open>
          <summary>
            <span className="task-ordinal">
              {String(task.ordinal).padStart(2, "0")}
            </span>
            <span>{task.title}</span>
            <StatusBadge status={task.assignee_role} type="role" size="sm" />
            <ChevronDown size={17} />
          </summary>
          <div className="task-body">
            <p>{task.description}</p>
            {!!task.acceptance_criteria?.length && (
              <ul aria-label="Acceptance criteria">
                {task.acceptance_criteria.map((criterion, index) => (
                  <li key={index}>
                    <span className="criterion-square" aria-hidden="true" />
                    {criterion}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
      ))}
    </section>
  );
};
