import React from "react";
import type { ConnectionStatus } from "../types";

export interface EventConnectionStatusProps {
  status: ConnectionStatus;
  className?: string;
}

export const EventConnectionStatus: React.FC<EventConnectionStatusProps> = ({
  status,
  className = "",
}) => {
  let label = "Live Stream";
  let dotColor = "bg-brand-accent";
  let textColor = "text-brand-accent";
  let pulse = true;

  if (status === "connecting") {
    label = "Connecting";
    dotColor = "bg-sky-400";
    textColor = "text-sky-400";
  } else if (status === "reconnecting") {
    label = "Reconnecting";
    dotColor = "bg-amber-400";
    textColor = "text-amber-400";
  } else if (status === "disconnected") {
    label = "Offline";
    dotColor = "bg-zinc-500";
    textColor = "text-workspace-muted";
    pulse = false;
  } else if (status === "preview_mode") {
    label = "Contract Fixture";
    dotColor = "bg-purple-400";
    textColor = "text-purple-400";
    pulse = false;
  }

  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-workspace-card border border-workspace-border font-mono text-[11px] ${className}`}
      title={`Event Stream State: ${status}`}
    >
      <span className="relative flex h-2 w-2 shrink-0">
        {pulse && (
          <span
            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${dotColor}`}
          />
        )}
        <span className={`relative inline-flex rounded-full h-2 w-2 ${dotColor}`} />
      </span>
      <span className={`hidden sm:inline text-xs ${textColor}`}>{label}</span>
    </div>
  );
};
