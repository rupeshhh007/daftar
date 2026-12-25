import React from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { TeamPage } from "./pages/TeamPage";
import { AppShell } from "./components/AppShell";
import { OfficeProvider } from "./context/OfficeContext";
import { ProjectProvider } from "./context/ProjectContext";
import { ProjectDashboardPage } from "./pages/ProjectDashboardPage";
import { ProjectsPage } from "./pages/ProjectsPage";

const DedicatedOfficePage = React.lazy(() =>
  import("./pages/DedicatedOfficePage").then((page) => ({
    default: page.DedicatedOfficePage,
  })),
);
const MissionDetailPage = React.lazy(() =>
  import("./pages/MissionDetailPage").then((page) => ({
    default: page.MissionDetailPage,
  })),
);
const ChatPage = React.lazy(() =>
  import("./pages/ChatPage").then((page) => ({ default: page.ChatPage })),
);
const BuildPage = React.lazy(() =>
  import("./pages/BuildPage").then((page) => ({ default: page.BuildPage })),
);
const TeamBuildPage = React.lazy(() =>
  import("./pages/TeamBuildPage").then((page) => ({
    default: page.TeamBuildPage,
  })),
);
const TeamAssistantPage = React.lazy(() =>
  import("./pages/TeamAssistantPage").then((page) => ({
    default: page.TeamAssistantPage,
  })),
);

function BuildSurface() {
  return useAuth()?.enabled ? <TeamBuildPage /> : <BuildPage />;
}
function ChatSurface() {
  return useAuth()?.enabled ? <TeamAssistantPage /> : <ChatPage />;
}

const AppRoutes: React.FC = () => {
  return (
    <Routes>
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

export default function WorkspaceRoutes() {
  const auth = useAuth();
  const { pathname } = useLocation();
  return (
    <ProjectProvider
      key={
        auth?.enabled
          ? `${auth.session?.user?.id}-${auth.workspace?.id}`
          : "local"
      }
    >
      <OfficeProvider
        live={
          pathname.startsWith("/app/projects/") ||
          pathname.startsWith("/app/build")
        }
      >
        <AppRoutes />
      </OfficeProvider>
    </ProjectProvider>
  );
}
