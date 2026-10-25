import React from "react";
import { ArrowUpRight } from "lucide-react";

const STARTERS = [
  {
    title: "Sketch an idea",
    color: "pink",
    prompt:
      "Help me sketch an approach for my project. Ask me what I want to build before suggesting a plan.",
  },
  {
    title: "Compare approaches",
    color: "yellow",
    prompt:
      "Help me compare two technical approaches. Ask me for the options and constraints first.",
  },
  {
    title: "Debug an issue",
    color: "blue",
    prompt:
      "Help me debug an issue. Ask me for the error message and relevant code first.",
  },
];

export const ChatStarterDesk: React.FC<{
  onSelect: (prompt: string) => void;
}> = ({ onSelect }) => (
  <div className="chat-starter-desk">
    <img
      src="/assets/studio/chat-telephone.webp"
      alt=""
      className="chat-telephone"
    />
    <div className="prompt-slips" aria-label="Chat starters">
      {STARTERS.map((starter) => (
        <button
          key={starter.title}
          type="button"
          className={`prompt-slip slip-${starter.color}`}
          onClick={() => onSelect(starter.prompt)}
        >
          <span>{starter.title}</span>
          <ArrowUpRight size={20} aria-hidden="true" />
        </button>
      ))}
    </div>
  </div>
);
