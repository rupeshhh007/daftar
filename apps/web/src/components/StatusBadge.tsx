import React from "react";
import type { AgentRole, AgentStatus, ApprovalDecision, RunState } from "../types";

export interface StatusBadgeProps {
  status: RunState | AgentStatus | ApprovalDecision | AgentRole | string;
  type?: "run" | "agent" | "decision" | "role";
  size?: "sm" | "md";
  showDot?: boolean;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  type = "run",
  size = "md",
  showDot = true,
}) => {
  let label = status.replace(/_/g, " ");
  let colorClasses = "bg-graphite-800 text-offwhite-subtle border-graphite-700";
  let dotColor = "bg-offwhite-subtle";

  // Run States
  if (status === "CREATED" || status === "QUEUED") {
    colorClasses = "bg-sky-500/10 text-sky-700 border-sky-500/20";
    dotColor = "bg-sky-400";
  } else if (status === "PLANNING" || status === "ACTIVE") {
    colorClasses = "bg-accent-lime/10 text-accent-lime border-accent-lime/25";
    dotColor = "bg-accent-lime animate-pulse";
  } else if (status === "AWAITING_APPROVAL" || status === "WAITING_FOR_APPROVAL") {
    colorClasses = "bg-amber-500/10 text-amber-700 border-amber-500/25";
    dotColor = "bg-amber-400 animate-pulse";
  } else if (status === "PLAN_APPROVED" || status === "approve") {
    colorClasses = "bg-emerald-500/10 text-emerald-700 border-emerald-500/25";
    dotColor = "bg-emerald-400";
    if (status === "PLAN_APPROVED") label = "Plan Approved";
    if (status === "approve") label = "Approved";
  } else if (status === "REJECTED" || status === "reject") {
    colorClasses = "bg-rose-500/10 text-rose-700 border-rose-500/25";
    dotColor = "bg-rose-400";
  } else if (status === "FAILED" || status === "ERROR") {
    colorClasses = "bg-rose-500/15 text-rose-700 border-rose-500/30";
    dotColor = "bg-rose-500";
  } else if (status === "CANCELLED") {
    colorClasses = "bg-graphite-750 text-offwhite-muted border-graphite-700";
    dotColor = "bg-offwhite-muted";
  } else if (status === "NOT_ACTIVATED") {
    colorClasses = "bg-graphite-800 text-offwhite-faint border-graphite-750";
    dotColor = "bg-graphite-600";
    label = "Not Activated";
  } else if (status === "IDLE") {
    colorClasses = "bg-graphite-800 text-offwhite-muted border-graphite-700";
    dotColor = "bg-slate-400";
  } else if (status === "request_changes") {
    colorClasses = "bg-amber-500/10 text-amber-700 border-amber-500/25";
    dotColor = "bg-amber-400";
    label = "Changes Requested";
  }

  // Roles
  if (type === "role") {
    showDot = false;
    if (status === "MANAGER") {
      colorClasses = "bg-blue-500/10 text-blue-700 border-blue-500/20";
    } else if (status === "PRODUCT_MANAGER") {
      colorClasses = "bg-emerald-500/10 text-emerald-700 border-emerald-500/20";
    } else if (status === "ENGINEER") {
      colorClasses = "bg-purple-500/10 text-purple-700 border-purple-500/20";
    } else if (status === "REVIEWER") {
      colorClasses = "bg-rose-500/10 text-rose-700 border-rose-500/20";
    }
  }

  const sizeClasses =
    size === "sm"
      ? "text-[10px] px-2 py-0.5"
      : "text-xs px-2.5 py-1";

  return (
    <span
      data-status={status}
      className={`studio-status inline-flex items-center gap-1.5 font-mono font-medium rounded-full border tracking-wide uppercase whitespace-nowrap ${sizeClasses} ${colorClasses}`}
    >
      {showDot && <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />}
      <span>{label}</span>
    </span>
  );
};
