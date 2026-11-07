import React from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { AuthGate } from "./components/AuthGate";
import { TeamPage } from "./pages/TeamPage";
import { AppShell } from "./components/AppShell";
import { OfficeProvider } from "./context/OfficeContext";
import { ProjectProvider } from "./context/ProjectContext";
import { ToastProvider } from "./context/ToastContext";
import { DedicatedOfficePage } from "./pages/DedicatedOfficePage";
import { LandingPage } from "./pages/LandingPage";
import { MissionDetailPage } from "./pages/MissionDetailPage";
import { ProjectDashboardPage } from "./pages/ProjectDashboardPage";
import { ProjectsPage } from "./pages/ProjectsPage";
import { ChatPage } from "./pages/ChatPage";
import { BuildPage } from "./pages/BuildPage";
import { TeamBuildPage } from "./pages/TeamBuildPage";
import { TeamAssistantPage } from "./pages/TeamAssistantPage";

function BuildSurface() {
  return useAuth()?.enabled ? <TeamBuildPage /> : <BuildPage />;
}
function ChatSurface() {
  return useAuth()?.enabled ? <TeamAssistantPage /> : <ChatPage />;
}

const AppRoutes: React.FC = () => {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route
        path="/app/team"
        element={
          <AppShell>
            <TeamPage />
          </AppShell>
        }
      />
      <Route
        path="/app"
        element={
          <AppShell>
            <ProjectsPage />
          </AppShell>
        }
      />
      <Route
        path="/app/chat"
        element={
          <AppShell>
            <ChatSurface />
          </AppShell>
        }
      />
      <Route
        path="/app/chat/:conversationId"
        element={
          <AppShell>
            <ChatSurface />
          </AppShell>
        }
      />
      <Route
        path="/app/build"
        element={
          <AppShell>
            <BuildSurface />
          </AppShell>
        }
      />
      <Route
        path="/app/build/:sessionId"
        element={
          <AppShell>
            <BuildSurface />
          </AppShell>
        }
      />
      <Route
        path="/app/projects/:projectId"
        element={
          <AppShell>
            <ProjectDashboardPage />
          </AppShell>
        }
      />
      <Route
        path="/app/projects/:projectId/missions/:runId"
        element={
          <AppShell>
            <MissionDetailPage />
          </AppShell>
        }
      />
      <Route
        path="/app/projects/:projectId/office"
        element={<DedicatedOfficePage />}
      />
      <Route path="/prototype/*" element={<Navigate to="/app" replace />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

function AppContent() {
  const auth = useAuth();
  const { pathname } = useLocation();
  if (pathname === "/") return <LandingPage />;
  return (
    <AuthGate>
      <ProjectProvider
        key={
          auth?.enabled
            ? `${auth.session?.user?.id}-${auth.workspace?.id}`
            : "local"
        }
      >
        <OfficeProvider live={!pathname.startsWith("/app/chat") && pathname !== "/app/team" && pathname !== "/app/new-workspace"}>
          <AppRoutes />
        </OfficeProvider>
      </ProjectProvider>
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
