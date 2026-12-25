import React from "react";
import { BrowserRouter, useLocation } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { AuthGate } from "./components/AuthGate";
import { ToastProvider } from "./context/ToastContext";
import { LandingPage } from "./pages/LandingPage";

const WorkspaceRoutes = React.lazy(() => import("./WorkspaceRoutes"));

class WorkspaceBoundary extends React.Component<
  React.PropsWithChildren,
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="team-entry">
        <section className="team-entry-paper">
          <h1>Workspace unavailable</h1>
          <p role="alert">
            This view couldn’t load. Check your connection and reload the page.
          </p>
          <button
            className="studio-button"
            onClick={() => window.location.reload()}
          >
            Reload page
          </button>
          <a className="subsection-link" href="/app">
            Back to projects
          </a>
        </section>
      </main>
    );
  }
}

function AppContent() {
  const { pathname } = useLocation();
  if (pathname === "/") return <LandingPage />;
  return (
    <AuthGate>
      <WorkspaceBoundary>
        <React.Suspense
          fallback={<main className="team-entry">Opening workspace…</main>}
        >
          <WorkspaceRoutes />
        </React.Suspense>
      </WorkspaceBoundary>
    </AuthGate>
  );
}

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
};

export default App;
