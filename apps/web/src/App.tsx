import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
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
import { PrototypeHub } from "./prototypes/PrototypeHub";
import { ChatEditorialPrototype } from "./prototypes/ChatEditorialPrototype";
import { BuildWorkbenchPrototype } from "./prototypes/BuildWorkbenchPrototype";
import { ProjectsIndexPrototype } from "./prototypes/ProjectsIndexPrototype";
import { MissionsWorkspacePrototype } from "./prototypes/MissionsWorkspacePrototype";

const AppRoutes: React.FC = () => {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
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
            <ChatPage />
          </AppShell>
        }
      />
      <Route
        path="/app/chat/:conversationId"
        element={
          <AppShell>
            <ChatPage />
          </AppShell>
        }
      />
      <Route
        path="/app/build"
        element={
          <AppShell>
            <BuildPage />
          </AppShell>
        }
      />
      <Route
        path="/app/build/:sessionId"
        element={
          <AppShell>
            <BuildPage />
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
      {/* Design Sprint — Isolated Stage 1 Visual Prototypes */}
      <Route path="/prototype" element={<Navigate to="/prototype/chat" replace />} />
      <Route
        path="/prototype/chat"
        element={
          <PrototypeHub>
            <ChatEditorialPrototype />
          </PrototypeHub>
        }
      />
      <Route
        path="/prototype/build"
        element={
          <PrototypeHub>
            <BuildWorkbenchPrototype />
          </PrototypeHub>
        }
      />
      <Route
        path="/prototype/projects"
        element={
          <PrototypeHub>
            <ProjectsIndexPrototype />
          </PrototypeHub>
        }
      />
      <Route
        path="/prototype/missions"
        element={
          <PrototypeHub>
            <MissionsWorkspacePrototype />
          </PrototypeHub>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};


export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ToastProvider>
        <ProjectProvider>
          <OfficeProvider>
            <AppRoutes />
          </OfficeProvider>
        </ProjectProvider>
      </ToastProvider>
    </BrowserRouter>
  );
};

export default App;
