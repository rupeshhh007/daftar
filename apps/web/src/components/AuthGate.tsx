import React from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { SignInPage } from "../pages/SignInPage";
import { CreateWorkspacePage, JoinWorkspacePage } from "../pages/TeamPage";

export function AuthGate({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const { pathname, search, hash } = useLocation();
  if (!auth?.enabled || (!pathname.startsWith("/app") && pathname !== "/join"))
    return <>{children}</>;
  if (auth.loading)
    return (
      <main className="team-entry" role="status">
        Opening your workspace…
      </main>
    );
  if (auth.error)
    return (
      <main className="team-entry">
        <section className="team-entry-paper">
          <h1>Connection unavailable.</h1>
          <p role="alert">{auth.error}</p>
          <button className="studio-button" onClick={() => void auth.refresh()}>
            Retry
          </button>
        </section>
      </main>
    );
  if (pathname === "/join" && !/^#[A-Za-z0-9_-]{32,100}$/.test(hash))
    return (
      <main className="team-entry">
        <section className="team-entry-paper">
          <h1>Invitation unavailable</h1>
          <p role="alert">This invitation link is incomplete. Ask your teammate for a new link.</p>
          <a className="studio-button" href="/app">Open Daftar</a>
        </section>
      </main>
    );
  if (!auth.session?.user)
    return (
      <SignInPage
        initialError={
          new URLSearchParams(search).get("signin") === "failed"
            ? "Sign-in couldn’t finish. Please try signing in again."
            : undefined
        }
      />
    );
  if (pathname === "/join") return <JoinWorkspacePage />;
  if (!auth.workspace || pathname === "/app/new-workspace")
    return <CreateWorkspacePage />;
  return <>{children}</>;
}
