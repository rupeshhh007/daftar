import React, { useState } from "react";
import {
  WorkspacePreview,
  WORKSPACE_PREVIEWS,
} from "../components/WorkspacePreview";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  ArrowRight,
  MessageSquare,
  Box,
  Folder,
} from "lucide-react";

export const LandingPage: React.FC = () => {
  const [selectedPreview, setSelectedPreview] = useState(0);
  return (
    <div className="studio-landing">
      <header className="landing-header">
        <Link to="/" className="studio-wordmark">
          daftar.
        </Link>
        <nav aria-label="Main">
          <Link to="/app/chat">Chat</Link>
          <Link to="/app/build">Build</Link>
          <Link to="/app">Projects</Link>
        </nav>
        <Link to="/app" className="studio-button button-yellow">
          Open Daftar <ArrowUpRight size={18} />
        </Link>
      </header>
      <main className="landing-main">
        <section className="landing-intro">
          <div className="landing-title">
            <h1>
              Daftar
              <br />
              <em>{WORKSPACE_PREVIEWS[selectedPreview].name}.</em>
            </h1>
            <Link to="/app" className="studio-button button-blue">
              Enter workspace <ArrowRight size={20} />
            </Link>
          </div>
          <WorkspacePreview
            selected={selectedPreview}
            onSelect={setSelectedPreview}
          />
        </section>
        <section className="landing-destinations" aria-label="Workspaces">
          {[
            {
              to: "/app/chat",
              title: "Chat",
              icon: MessageSquare,
              color: "pink",
            },
            { to: "/app/build", title: "Build", icon: Box, color: "yellow" },
            { to: "/app", title: "Projects", icon: Folder, color: "blue" },
          ].map(({ to, title, icon: Icon, color }) => (
            <Link
              to={to}
              key={title}
              className={`destination destination-${color}`}
            >
              <Icon size={28} strokeWidth={1.6} />
              <span>{title}</span>
              <ArrowUpRight size={24} />
            </Link>
          ))}
        </section>
      </main>
      <footer className="landing-footer">
        <span>दफ़्तर / daftar</span>
        <a
          href="https://github.com/rupeshhh007/daftar"
          target="_blank"
          rel="noreferrer"
        >
          GitHub <ArrowUpRight size={14} />
        </a>
      </footer>
    </div>
  );
};
