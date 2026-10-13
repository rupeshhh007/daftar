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
  let dotColor = "bg-accent-lime";
  let textColor = "text-accent-lime";
  let pulse = true;

  if (status === "connecting") {
    label = "Connecting...";
    dotColor = "bg-sky-400";
    textColor = "text-sky-400";
  } else if (status === "reconnecting") {
    label = "Reconnecting...";
    dotColor = "bg-amber-400";
    textColor = "text-amber-400";
  } else if (status === "disconnected") {
    label = "Offline";
    dotColor = "bg-graphite-500";
    textColor = "text-offwhite-subtle";
    pulse = false;
  } else if (status === "preview_mode") {
    label = "Contract Fixture";
    dotColor = "bg-purple-400";
    textColor = "text-purple-400";
    pulse = false;
  }

  return (
    <div
      className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-graphite-900 border border-graphite-750 font-mono text-[11px] ${className}`}
      title={`Event Stream State: ${status}`}
    >
      <span className="relative flex h-2 w-2">
        {pulse && (
          <span
            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${dotColor}`}
          />
        )}
        <span className={`relative inline-flex rounded-full h-2 w-2 ${dotColor}`} />
      </span>
      <span className={textColor}>{label}</span>
    </div>
  );
};
