import React from "react";
import {
  CheckCircle2,
  Clock,
  Terminal,
  FileCode,
  FileCheck,
  AlertCircle,
  XCircle,
  HelpCircle,
  Sparkles,
  Ban,
} from "lucide-react";
import type { CodingStreamEvent } from "../types";

export interface BuildEventTimelineProps {
  events: CodingStreamEvent[];
  latestSeq?: number;
  className?: string;
}

export const BuildEventTimeline: React.FC<BuildEventTimelineProps> = ({
  events,
  latestSeq,
  className = "",
}) => {
  const displaySeq = latestSeq !== undefined ? latestSeq : events.length;

  return (
    <div className={`flex flex-col space-y-4 font-sans ${className}`}>
      {/* Header bar matching Reference 02 / 03 */}
      <div className="flex items-center justify-between pb-2 border-b border-studio-line">
        <div className="text-[11px] font-bold uppercase tracking-wider text-studio-muted">
          Activity / Event Log
        </div>
        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-studio-paper text-studio-blue border border-studio-line">
          SEQ {String(displaySeq).padStart(3, "0")}
        </span>
      </div>

      {/* Events timeline */}
      {events.length === 0 ? (
        <div className="p-6 text-center text-xs text-studio-muted bg-studio-paper rounded-xl border border-studio-line">
          <Clock className="w-5 h-5 mx-auto mb-2 opacity-40 text-studio-ink" />
          <span>Awaiting execution events from Codex app-server...</span>
        </div>
      ) : (
        <div className="relative pl-5 space-y-4 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-[1px] before:bg-studio-surface">
          {events.map((evt, idx) => {
            const formattedTime = new Date(evt.occurred_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            });
            const eventConfig = getEventDisplay(evt);

            return (
              <div key={evt.id || idx} className="relative group">
                {/* Node icon */}
                <div
                  className={`absolute -left-5 top-0.5 w-4 h-4 rounded-full flex items-center justify-center ring-4 ring-studio-line ${eventConfig.iconBg}`}
                >
                  {eventConfig.icon}
                </div>

                {/* Event Content */}
                <div className="text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-studio-ink">{eventConfig.title}</span>
                    <span className="text-[10px] font-mono text-studio-muted shrink-0">
                      {formattedTime} · {eventConfig.badge}
                    </span>
                  </div>

                  {eventConfig.description && (
                    <p className="text-[11px] text-studio-muted mt-0.5 leading-relaxed break-words font-mono">
                      {eventConfig.description}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Principle Card matching Reference 02 / 03 */}
      <div className="p-3 rounded-xl bg-studio-paper border border-studio-line text-[11px] text-studio-muted">
        <div className="text-[10px] font-bold uppercase tracking-wider text-studio-ink/80 mb-0.5">
          No Fictional Activity
        </div>
        <p className="leading-snug">
          Timeline content must come from persisted coding events and their sequence numbers.
        </p>
      </div>
    </div>
  );
};

function getEventDisplay(evt: CodingStreamEvent): {
  title: string;
  description: string;
  badge: string;
  iconBg: string;
  icon: React.ReactNode;
} {
  const p = evt.payload || {};
  const item = (p.item as Record<string, unknown>) || {};
  const command = (item.command as string[] | string) || "";
  const commandStr = Array.isArray(command) ? command.join(" ") : String(command);

  switch (evt.type) {
    case "coding.session_started":
      return {
        title: "Session initialized",
        description: `Isolated workspace created / Mode: ${p.mode || "workspace_write"}`,
        badge: "start",
        iconBg: "bg-emerald-500 text-studio-muted",
        icon: <CheckCircle2 className="w-3 h-3 stroke-[3]" />,
      };
    case "coding.file_inspected":
      return {
        title: "Inspected repository",
        description: commandStr ? `Ran: ${commandStr}` : "Read application source and tests",
        badge: "tool",
        iconBg: "bg-emerald-500 text-studio-muted",
        icon: <CheckCircle2 className="w-3 h-3 stroke-[3]" />,
      };
    case "coding.edit_proposed":
      return {
        title: "Proposed file changes",
        description: item.path ? `Diff proposed for ${item.path}` : "File changes staged for review",
        badge: "edit",
        iconBg: "bg-emerald-500 text-studio-muted",
        icon: <FileCode className="w-3 h-3 stroke-[3]" />,
      };
    case "coding.edit_applied":
      return {
        title: "Applied file edit",
        description: item.path ? `Modified ${item.path}` : "File changes written to worktree",
        badge: "edit",
        iconBg: "bg-emerald-500 text-studio-muted",
        icon: <FileCheck className="w-3 h-3 stroke-[3]" />,
      };
    case "coding.command_started":
      return {
        title: "Command execution started",
        description: commandStr ? `$ ${commandStr}` : "Subprocess launched in isolated workspace",
        badge: "cmd",
        iconBg: "bg-emerald-500 text-studio-muted",
        icon: <Terminal className="w-3 h-3 stroke-[3]" />,
      };
    case "coding.command_completed":
      return {
        title: "Command completed",
        description: commandStr ? `Finished: ${commandStr}` : "Subprocess exited cleanly",
        badge: "cmd",
        iconBg: "bg-emerald-500 text-studio-muted",
        icon: <CheckCircle2 className="w-3 h-3 stroke-[3]" />,
      };
    case "coding.test_started":
      return {
        title: "Test execution started",
        description: commandStr ? `$ ${commandStr}` : "Running automated tests",
        badge: "test",
        iconBg: "bg-emerald-500 text-studio-muted",
        icon: <Terminal className="w-3 h-3 stroke-[3]" />,
      };
    case "coding.test_completed":
      return {
        title: "Test suite completed",
        description: commandStr ? `Tested: ${commandStr}` : "Test execution finished",
        badge: "test",
        iconBg: "bg-emerald-500 text-studio-muted",
        icon: <CheckCircle2 className="w-3 h-3 stroke-[3]" />,
      };
    case "coding.approval_required":
      return {
        title: "Approval requested",
        description: (p.reason as string) || (p.command ? (p.command as string[]).join(" ") : "Permission required for tool action"),
        badge: "approval",
        iconBg: "bg-amber-400 text-studio-muted",
        icon: <AlertCircle className="w-3 h-3 stroke-[3]" />,
      };
    case "coding.approval_resolved":
      return {
        title: `Approval ${p.decision || "resolved"}`,
        description: `Operator decision: ${p.decision}`,
        badge: "approval",
        iconBg: p.decision === "approve" ? "bg-emerald-500 text-studio-muted" : "bg-rose-500 text-studio-muted",
        icon: p.decision === "approve" ? <CheckCircle2 className="w-3 h-3 stroke-[3]" /> : <XCircle className="w-3 h-3 stroke-[3]" />,
      };
    case "coding.agent_message_delta":
      return {
        title: "Agent message updated",
        description: (p.delta as string) || "Codex commentary streaming...",
        badge: "msg",
        iconBg: "bg-studio-yellow text-studio-muted",
        icon: <Sparkles className="w-3 h-3 stroke-[3]" />,
      };
    case "coding.session_finished":
      return {
        title: "Session finished",
        description: "Task completed with verified diff evidence",
        badge: "done",
        iconBg: "bg-emerald-400 text-studio-muted",
        icon: <CheckCircle2 className="w-3 h-3 stroke-[3]" />,
      };
    case "coding.session_failed":
      return {
        title: "Session failed",
        description: (p.error_code as string) || "Execution terminated with error",
        badge: "error",
        iconBg: "bg-rose-500 text-studio-muted",
        icon: <AlertCircle className="w-3 h-3 stroke-[3]" />,
      };
    case "coding.session_cancelled":
      return {
        title: "Session cancelled",
        description: "Terminated by operator request",
        badge: "cancelled",
        iconBg: "bg-[#4e5467] text-studio-ink",
        icon: <Ban className="w-3 h-3 stroke-[3]" />,
      };
    default:
      return {
        title: String(evt.type).replace("coding.", "").replace(/_/g, " "),
        description: "",
        badge: "event",
        iconBg: "bg-studio-paper text-studio-muted",
        icon: <HelpCircle className="w-3 h-3" />,
      };
  }
}
