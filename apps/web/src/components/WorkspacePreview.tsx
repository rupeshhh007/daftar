import React, { useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";

export const WORKSPACE_PREVIEWS = [
  {
    name: "Office",
    image: "office-diorama.webp",
    alt: "Pixel-art studio with four desks, a planning table and leafy plants",
    to: "/app",
    action: "Choose a project",
  },
  {
    name: "Chat",
    image: "chat-telephone.webp",
    alt: "Cobalt telephone with a pink receiver and floating paper conversations",
    to: "/app/chat",
    action: "Open chat",
  },
  {
    name: "Build",
    image: "build-toolbox.webp",
    alt: "Open cobalt toolbox with a circuit board and colourful tools",
    to: "/app/build",
    action: "Open build",
  },
  {
    name: "Projects",
    image: "project-archive.webp",
    alt: "Teal archive cabinet with colourful project folders",
    to: "/app",
    action: "Open projects",
  },
] as const;

export const WorkspacePreview: React.FC<{
  selected: number;
  onSelect: (index: number) => void;
}> = ({ selected, onSelect }) => {
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const preview = WORKSPACE_PREVIEWS[selected];
  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    let next: number;
    if (event.key === "ArrowRight")
      next = (index + 1) % WORKSPACE_PREVIEWS.length;
    else if (event.key === "ArrowLeft")
      next =
        (index + WORKSPACE_PREVIEWS.length - 1) % WORKSPACE_PREVIEWS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = WORKSPACE_PREVIEWS.length - 1;
    else return;
    event.preventDefault();
    onSelect(next);
    tabs.current[next]?.focus();
  };
  return (
    <div className="landing-office workspace-preview">
      <div
        className="workspace-preview-tabs"
        role="tablist"
        aria-label="Explore Daftar"
      >
        {WORKSPACE_PREVIEWS.map((item, index) => (
          <button
            key={item.name}
            ref={(node) => {
              tabs.current[index] = node;
            }}
            type="button"
            id={`preview-tab-${index}`}
            role="tab"
            aria-selected={selected === index}
            aria-controls="workspace-preview-panel"
            tabIndex={selected === index ? 0 : -1}
            onClick={() => onSelect(index)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {item.name}
          </button>
        ))}
      </div>
      <div
        id="workspace-preview-panel"
        role="tabpanel"
        aria-labelledby={`preview-tab-${selected}`}
      >
        <div
          className={`workspace-preview-art preview-${preview.name.toLowerCase()}`}
          key={preview.name}
        >
          <img
            src={`/assets/studio/${preview.image}`}
            alt={preview.alt}
            width={1200}
            height={900}
          />
        </div>
        <div className="workspace-preview-caption">
          <span>Daftar {preview.name}</span>
          <Link to={preview.to}>
            {preview.action}
            <ArrowUpRight size={17} />
          </Link>
        </div>
      </div>
    </div>
  );
};
