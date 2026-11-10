import React, { useState, useEffect, useRef, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search,
  MessageSquare,
  Terminal,
  FolderKanban,
  CheckSquare,
  Radio,
  Plus,
  Home,
  ArrowRight,
  X,
} from "lucide-react";
import { useProjects } from "../context/ProjectContext";

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

interface CommandAction {
  id: string;
  category: "Navigation" | "Quick Action";
  label: string;
  shortcut?: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
}) => {
  const navigate = useNavigate();
  const { currentProject, projects, previewMode } = useProjects();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const effectiveProjectId =
    currentProject?.id ||
    (projects.length > 0
      ? projects[0].id
      : "10000000-0000-4000-8000-000000000001");

  const withPreview = (path: string) => {
    if (!previewMode) return path;
    return path.includes("?") ? `${path}&preview=true` : `${path}?preview=true`;
  };

  const actions: CommandAction[] = useMemo(() => {
    return [
      {
        id: "nav-chat",
        category: "Navigation",
        label: "Open Chat",
        shortcut: "G C",
        icon: MessageSquare,
        onSelect: () => navigate("/app/chat"),
      },
      {
        id: "nav-build",
        category: "Navigation",
        label: "Open Build Workbench",
        shortcut: "G B",
        icon: Terminal,
        onSelect: () => navigate("/app/build"),
      },
      {
        id: "nav-projects",
        category: "Navigation",
        label: "Open Projects",
        shortcut: "G P",
        icon: FolderKanban,
        onSelect: () => navigate(withPreview("/app")),
      },
      {
        id: "nav-missions",
        category: "Navigation",
        label: "Open Missions",
        shortcut: "G M",
        icon: CheckSquare,
        onSelect: () =>
          navigate(withPreview(`/app/projects/${effectiveProjectId}#missions`)),
      },
      {
        id: "nav-live",
        category: "Navigation",
        label: "Open Daftar Live Office",
        shortcut: "G L",
        icon: Radio,
        onSelect: () =>
          navigate(withPreview(`/app/projects/${effectiveProjectId}/office`)),
      },
      {
        id: "nav-home",
        category: "Navigation",
        label: "Go to Home",
        icon: Home,
        onSelect: () => navigate("/"),
      },
      {
        id: "act-new-chat",
        category: "Quick Action",
        label: "Start New Chat",
        shortcut: "N C",
        icon: Plus,
        onSelect: () => navigate("/app/chat"),
      },
      {
        id: "act-new-build",
        category: "Quick Action",
        label: "Launch Build Session",
        shortcut: "N B",
        icon: Terminal,
        onSelect: () => navigate("/app/build"),
      },
    ];
  }, [navigate, effectiveProjectId, previewMode]);

  // Filter actions based on query
  const filteredActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (action) =>
        action.label.toLowerCase().includes(q) ||
        action.category.toLowerCase().includes(q),
    );
  }, [actions, query]);

  // Reset selected index when filtered list changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [filteredActions]);

  // Focus input and lock scroll on open
  useEffect(() => {
    if (isOpen) {
      const previousFocus = document.activeElement as HTMLElement | null;
      setQuery("");
      setSelectedIndex(0);
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
      return () => {
        clearTimeout(timer);
        previousFocus?.focus();
      };
    }
  }, [isOpen]);

  useEffect(() => {
    listRef.current?.children[selectedIndex]?.scrollIntoView?.({
      block: "nearest",
    });
  }, [selectedIndex]);

  // Keyboard navigation inside palette
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Tab") {
      const controls = Array.from(
        e.currentTarget.querySelectorAll<HTMLElement>(
          'input, button:not([tabindex="-1"])',
        ),
      );
      const first = controls[0],
        last = controls[controls.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      }
      if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex(
        (prev) => (prev + 1) % Math.max(1, filteredActions.length),
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex(
        (prev) =>
          (prev - 1 + filteredActions.length) %
          Math.max(1, filteredActions.length),
      );
    } else if (e.key === "Enter" && e.target === inputRef.current) {
      e.preventDefault();
      if (filteredActions[selectedIndex]) {
        filteredActions[selectedIndex].onSelect();
        onClose();
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command Menu"
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 sm:pt-28 px-4"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-150"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Dialog */}
      <div
        className="command-sheet relative w-full max-w-xl bg-studio-paper text-studio-ink border border-studio-line rounded-2xl shadow-2xl overflow-hidden z-10 flex flex-col animate-in zoom-in-95 duration-150 select-none"
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar */}
        <div className="command-search flex items-center gap-3 px-4 py-3.5 border-b border-studio-line bg-studio-paper">
          <Search className="w-4 h-4 text-studio-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search commands"
            aria-label="Search commands"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-results"
            aria-activedescendant={
              filteredActions[selectedIndex]
                ? `command-${filteredActions[selectedIndex].id}`
                : undefined
            }
            className="flex-1 bg-transparent text-sm text-studio-ink placeholder-studio-muted focus:outline-hidden font-sans"
          />
          <button
            type="button"
            className="icon-button"
            aria-label="Close command menu"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>

        {/* Results List */}
        <div
          ref={listRef}
          id="command-results"
          role="listbox"
          aria-label="Commands"
          className="max-h-80 overflow-y-auto p-2 space-y-1"
        >
          {filteredActions.length === 0 ? (
            <div className="py-8 text-center text-xs text-studio-muted font-mono">
              No matching commands found.
            </div>
          ) : (
            filteredActions.map((action, idx) => {
              const Icon = action.icon;
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={action.id}
                  id={`command-${action.id}`}
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={-1}
                  type="button"
                  onClick={() => {
                    action.onSelect();
                    onClose();
                  }}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`command-option w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                    isSelected
                      ? "bg-studio-yellow text-studio-ink font-bold shadow-xs"
                      : "text-studio-ink/80 hover:bg-studio-paper hover:text-studio-ink"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon
                      className={`w-4 h-4 ${
                        isSelected ? "text-studio-ink" : "text-studio-muted"
                      }`}
                    />
                    <span>{action.label}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    {isSelected && (
                      <ArrowRight className="w-3.5 h-3.5 text-studio-ink" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
