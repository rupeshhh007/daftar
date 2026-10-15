import React from "react";
import { Link, useLocation, Outlet } from "react-router-dom";

export const PrototypeHub: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const [isMinimized, setIsMinimized] = React.useState(false);

  const prototypes = [
    { path: "/prototype/chat", label: "01 · Chat", ref: "01_Daftar_Chat_Editorial.png" },
    { path: "/prototype/build", label: "02 · Build", ref: "02_Daftar_Build_Workbench.png" },
    { path: "/prototype/projects", label: "03 · Projects", ref: "03_Daftar_Projects_Index.png" },
    { path: "/prototype/missions", label: "04 · Missions", ref: "04_Daftar_Missions_Workspace.png" },
  ];

  return (
    <div className="relative w-full min-h-screen bg-ink font-sans text-paper-dark">
      {/* Floating Prototype Switcher Pill */}
      <aside
        aria-label="Prototype switcher"
        className="fixed bottom-4 right-4 z-50 flex items-center gap-1.5 bg-ink-pure/95 backdrop-blur-md border border-ink-border px-3 py-1.5 rounded-full shadow-2xl text-xs font-mono select-none"
      >
        <button
          type="button"
          onClick={() => setIsMinimized(!isMinimized)}
          className="flex items-center gap-1.5 text-accent font-semibold tracking-wide pr-2 border-r border-ink-border hover:opacity-80 transition-opacity"
          title="Toggle switcher"
        >
          <span className="w-2 h-2 rounded-full bg-accent animate-pulse" />
          <span>STAGE 1 {isMinimized ? "▼" : "▲"}</span>
        </button>

        {!isMinimized && (
          <>
            {prototypes.map((p) => {
              const isActive = location.pathname === p.path;
              return (
                <Link
                  key={p.path}
                  to={p.path}
                  className={`px-2.5 py-1 rounded-full transition-all text-[11px] font-medium tracking-tight ${
                    isActive
                      ? "bg-accent text-ink font-bold shadow-sm"
                      : "text-ink-subtle hover:text-paper hover:bg-ink-panel"
                  }`}
                >
                  {p.label}
                </Link>
              );
            })}
            <Link
              to="/app"
              className="ml-1 pl-2 border-l border-ink-border text-ink-muted hover:text-paper text-[11px] transition-colors"
              title="Return to production app"
            >
              Exit ↗
            </Link>
          </>
        )}
      </aside>

      {/* Prototype Content */}
      <main className="w-full min-h-screen">
        {children || <Outlet />}
      </main>
    </div>
  );
};

export default PrototypeHub;
