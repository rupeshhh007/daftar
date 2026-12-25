import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams, Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, RefreshCw } from "lucide-react";
import { api, ApiClientError } from "../api/client";
import { ApprovalPanel } from "../components/ApprovalPanel";
import { LiveActivityTimeline } from "../components/LiveActivityTimeline";
import { MissionTaskProgress } from "../components/MissionTaskProgress";
import { MissionAutopilot } from "../components/MissionAutopilot";
import { useAuth } from "../context/AuthContext";
import { PlannedTaskList } from "../components/PlannedTaskList";
import { PlanSummary } from "../components/PlanSummary";
import { StatusBadge } from "../components/StatusBadge";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";

type MissionTab = "plan" | "tasks" | "activity" | "review";
const baseTabs: { id: MissionTab; label: string }[] = [
  { id: "plan", label: "Plan" },
  { id: "tasks", label: "Tasks" },
  { id: "activity", label: "Activity" },
];

export const MissionDetailPage: React.FC = () => {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { projectId, runId } = useParams<{
    projectId: string;
    runId: string;
  }>();
  const { currentProject, previewMode, enablePreviewMode, disablePreviewMode } =
    useProjects();
  const { runSnapshot, setSnapshot, setActiveRunId } = useOffice();
  const [loading, setLoading] = useState(false);
  const [loadedRunId, setLoadedRunId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<MissionTab>("plan");
  const tabs = auth?.enabled ? [...baseTabs, { id: "review" as const, label: "Review" }] : baseTabs;
  useEffect(() => {
    const selected = location.hash.slice(1);
    setActiveTab(selected === "tasks" || selected === "activity" || (selected === "review" && auth?.enabled) ? selected : "plan");
  }, [location.hash, runId, auth?.enabled]);
  function selectTab(tab: MissionTab) {
    setActiveTab(tab);
    navigate({ pathname: location.pathname, search: location.search, hash: tab === "plan" ? "" : `#${tab}` }, { replace: true });
  }
  function openReview() {
    selectTab("review");
    requestAnimationFrame(() => {
      document.getElementById("mission-tab-review")?.focus();
      document.getElementById("mission-content")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    });
  }
  const request = useRef(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const fetchMission = useCallback(async () => {
    const version = ++request.current;
    setError(null);
    setLoadedRunId(null);
    if (previewMode) {
      setSnapshot(FIXTURE_RUN_SNAPSHOT);
      setLoading(false);
      return;
    }
    if (!runId) return;
    setLoading(true);
    try {
      const snapshot = await api.getRun(runId);
      if (version === request.current) {
        if (projectId && snapshot.run.project_id !== projectId) throw new Error("This mission belongs to a different project.");
        setSnapshot(snapshot);
        setActiveRunId(runId);
        setLoadedRunId(runId);
      }
    } catch (cause) {
      if (version !== request.current) return;
      setError(
        cause instanceof ApiClientError && cause.isPhaseBNotImplemented
          ? "Mission details are unavailable."
          : cause instanceof Error
            ? cause.message
            : "Couldn’t load this mission.",
      );
    } finally {
      if (version === request.current) setLoading(false);
    }
  }, [runId, projectId, previewMode, currentProject?.id, setSnapshot, setActiveRunId]);

  useEffect(() => {
    void fetchMission();
    return () => {
      request.current++;
    };
  }, [fetchMission]);
  const snapshot = previewMode
    ? FIXTURE_RUN_SNAPSHOT
    : loadedRunId === runId && runSnapshot?.run.id === runId && !error
      ? runSnapshot
      : null;
  const plan = snapshot?.current_plan;
  useEffect(() => {
    if (plan && activeTab === "review" && location.hash === "#review") {
      document.getElementById("mission-tab-review")?.scrollIntoView?.({block:"nearest"});
    }
  }, [plan?.id, activeTab, location.hash]);
  const projectPath = `/app/projects/${projectId || currentProject?.id || "default"}`;
  const workView = new URLSearchParams(location.search).get("work") === "changes" ? "changes" : "checks";
  const suffix = previewMode ? "?preview=true" : "";

  return (
    <div
      className="mission-workspace mission-document-page"
      aria-busy={loading || undefined}
    >
      {previewMode && (
        <div className="workspace-notice">
          <span>Sample mission</span>
          <button type="button" onClick={disablePreviewMode}>
            Exit preview
          </button>
        </div>
      )}
      <header className="mission-masthead">
        <Link
          to={`${projectPath}${suffix}`}
          className="icon-button"
          title="Return to Dashboard"
          aria-label="Return to dashboard"
        >
          <ArrowLeft size={20} />
        </Link>
        <h1>
          {snapshot?.run.title || (loading ? "Loading mission…" : snapshot?.run.request_text.split("\n").find(line => line.trim())?.replace(/^#+\s*/, "").slice(0, 120) || "Mission")}
        </h1>
        {snapshot && (!auth?.enabled || snapshot.run.state !== "PLAN_APPROVED") && <StatusBadge status={snapshot.run.state} size="sm" />}
        {!auth?.enabled && !previewMode && snapshot?.run.state === "PLAN_APPROVED" && plan && (
          <Link
            className="studio-button studio-button-primary"
            to={`/app/build?mission=${snapshot.run.id}&plan=${plan.id}`}
          >
            Build this plan <ArrowUpRight size={17} />
          </Link>
        )}
        <Link to={`${projectPath}/office${suffix}`} className="subsection-link">
          Office <ArrowUpRight size={17} />
        </Link>
      </header>
      {activeTab !== "review" && !previewMode && auth?.enabled && snapshot?.run.state === "PLAN_APPROVED" && plan && <MissionAutopilot key={plan.id} planId={plan.id} missionId={snapshot.run.id} initialView={workView} repositoryPath={`${projectPath}#files`} onOpenReview={openReview} onOpenTasks={() => { selectTab("tasks"); requestAnimationFrame(() => { document.getElementById("mission-tab-tasks")?.focus(); document.getElementById("mission-content")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); }); }} />}
      <div className="mission-tabs" role="tablist" aria-label="Mission">
        {tabs.map((tab, index) => (
          <button
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            key={tab.id}
            id={`mission-tab-${tab.id}`}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.id}
            aria-controls="mission-content"
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => selectTab(tab.id)}
            onKeyDown={(event) => {
              const next =
                event.key === "ArrowRight"
                  ? (index + 1) % tabs.length
                  : event.key === "ArrowLeft"
                    ? (index - 1 + tabs.length) % tabs.length
                    : event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? tabs.length - 1
                        : -1;
              if (next >= 0) {
                event.preventDefault();
                selectTab(tabs[next].id);
                tabRefs.current[next]?.focus();
              }
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {loading && (
        <p className="sr-only" role="status">
          Loading mission…
        </p>
      )}
      {error && (
        <div className="mission-load-error" role="alert">
          <p>{error}</p>
          <div>
            <button
              className="studio-button"
              type="button"
              onClick={() => void fetchMission()}
            >
              <RefreshCw size={16} />
              Retry
            </button>
            <button
              className="studio-button"
              type="button"
              onClick={enablePreviewMode}
            >
              View sample
            </button>
          </div>
        </div>
      )}
      <div
        id="mission-content"
        role="tabpanel"
        aria-labelledby={`mission-tab-${activeTab}`}
        tabIndex={0}
        className="mission-document-grid"
      >
        <div className="mission-document-content">
          <div key={`${runId}-${activeTab}`} className="subsection-enter">
            {activeTab === "plan" &&
              (plan ? (
                <PlanSummary plan={plan} />
              ) : (
                !loading &&
                !error && <p className="subsection-empty">No plan yet</p>
              ))}
            {activeTab === "tasks" && (
              plan && auth?.enabled && !previewMode ? <MissionTaskProgress key={plan.id} plan={plan} missionId={snapshot!.run.id} /> : <PlannedTaskList tasks={plan?.tasks || []} />
            )}
            {activeTab === "review" && (plan && auth?.enabled && !previewMode ? <MissionTaskProgress key={plan.id} plan={plan} missionId={snapshot!.run.id} reviewOnly /> : <p>No implementation to review yet</p>)}
            {activeTab === "activity" && (
              <LiveActivityTimeline showTitle={false} searchable />
            )}
          </div>
          <div className="mission-approval" hidden={activeTab === "activity" || activeTab === "review"}>
            {snapshot?.run.state === "AWAITING_APPROVAL" &&
              snapshot.pending_approval && (
                <ApprovalPanel
                  key={snapshot.pending_approval.id}
                  showTitle={false}
                  approvalId={snapshot.pending_approval?.id}
                  expectedVersion={plan?.version || 1}
                />
              )}
          </div>
        </div>

      </div>
    </div>
  );
};
