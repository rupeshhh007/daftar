import { StudioDialog } from "../components/StudioDialog";
import { StudioSelect } from "../components/StudioSelect";
import React, { useState, useEffect, useRef } from "react";
import {
  Link,
  useParams,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { api } from "../api/client";
import {
  Play,
  Square,
  Plus,
  GitBranch,
  AlertTriangle,
  Copy,
  Check,
  ShieldAlert,
  OctagonX,
  PanelLeft,
  PanelRight,
  FileCode,
} from "lucide-react";
import {
  runtimeApi,
  type CodingStreamEvent,
  type CodingSessionResponse,
  type RepositoryResponse,
  type ToolApprovalResponse,
} from "../api/runtimeClient";
import { DiffViewer } from "../components/DiffViewer";
import { OperatorControlPanel } from "../components/OperatorControlPanel";
import { BuildEventTimeline } from "../components/BuildEventTimeline";
import { ResizablePanels } from "../components/ResizablePanels";
import type {
  ConnectionStatusResponse,
  RuntimeCapabilitiesResponse,
  ModelChoice,
  RunSnapshotResponse,
} from "../types";

export const BuildPage: React.FC = () => {
  const { sessionId } = useParams<{ sessionId?: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const missionId = searchParams.get("mission");
  const planId = searchParams.get("plan");
  const [sourceMission, setSourceMission] =
    useState<RunSnapshotResponse | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);

  // State
  const [session, setSession] = useState<CodingSessionResponse | null>(null);
  const [events, setEvents] = useState<CodingStreamEvent[]>([]);
  const [approvals, setApprovals] = useState<ToolApprovalResponse[]>([]);
  const [repositories, setRepositories] = useState<RepositoryResponse[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<RepositoryResponse | null>(
    null,
  );
  const [connection, setConnection] = useState<ConnectionStatusResponse | null>(
    null,
  );
  const [capabilities, setCapabilities] =
    useState<RuntimeCapabilitiesResponse | null>(null);
  const [models, setModels] = useState<ModelChoice[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedWorktree, setCopiedWorktree] = useState(false);

  // Responsive panel states
  const [timelineOpen, setTimelineOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);

  // New session modal & inline task entry state
  const [newSessionOpen, setNewSessionOpen] = useState(Boolean(missionId));
  const [taskPrompt, setTaskPrompt] = useState("");
  const [taskMode, setTaskMode] = useState<"workspace_write" | "read_only">(
    "workspace_write",
  );
  const [taskModel, setTaskModel] = useState("");
  const [isSubmittingSession, setIsSubmittingSession] = useState(false);

  // Register repo modal state
  const [registerRepoOpen, setRegisterRepoOpen] = useState(false);
  const [repoPathInput, setRepoPathInput] = useState("");

  // Middle tab state: "changes" | "tests" | "session"
  const [activeTab, setActiveTab] = useState<"changes" | "tests" | "session">(
    "changes",
  );

  const eventSourceCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let active = true;
    setSourceMission(null);
    setSourceError(null);
    if (!missionId) return;
    setNewSessionOpen(true);
    void api
      .getRun(missionId)
      .then((snapshot) => {
        if (!active) return;
        if (
          snapshot.run.state !== "PLAN_APPROVED" ||
          !snapshot.current_plan ||
          snapshot.current_plan.id !== planId
        ) {
          setSourceError("Open the latest approved plan to start this build.");
          return;
        }
        setSourceMission(snapshot);
        setTaskPrompt(
          `Implement the approved mission: ${snapshot.run.title || snapshot.current_plan.summary}`,
        );
      })
      .catch((cause: unknown) => {
        if (active)
          setSourceError(
            cause instanceof Error
              ? cause.message
              : "Couldn’t load the approved plan.",
          );
      });
    return () => {
      active = false;
    };
  }, [missionId, planId]);

  // Load repositories, connection, capabilities, and models
  useEffect(() => {
    let active = true;

    async function init() {
      try {
        await runtimeApi.ensureSession();
        if (!active) return;

        const [repoRes, connRes, capRes, modelsRes] = await Promise.allSettled([
          runtimeApi.listRepositories(),
          runtimeApi.getConnectionStatus(),
          runtimeApi.getCapabilities(),
          runtimeApi.getModels(),
        ]);

        if (active) {
          if (repoRes.status === "fulfilled" && repoRes.value?.items) {
            setRepositories(repoRes.value.items);
            if (repoRes.value.items.length > 0) {
              setSelectedRepo(repoRes.value.items[0]);
            }
          }
          if (connRes.status === "fulfilled") {
            setConnection(connRes.value);
          }
          if (capRes.status === "fulfilled") {
            setCapabilities(capRes.value);
          }
          if (
            modelsRes.status === "fulfilled" &&
            modelsRes.value.items.length > 0
          ) {
            setModels(modelsRes.value.items);
            setTaskModel(modelsRes.value.items[0].slug);
          }
        }
      } catch (err) {
        if (active) {
          setErrorBanner(
            (err as Error).message || "Failed to initialize runtime",
          );
        }
      }
    }

    init();

    return () => {
      active = false;
      if (eventSourceCleanupRef.current) {
        eventSourceCleanupRef.current();
        eventSourceCleanupRef.current = null;
      }
    };
  }, []);

  // When sessionId changes, load session snapshot, approvals, and subscribe to events
  useEffect(() => {
    if (!sessionId) {
      setSession(null);
      setEvents([]);
      setApprovals([]);
      return;
    }

    let isMounted = true;
    setErrorBanner(null);

    async function loadSession() {
      try {
        const [sessionRes, approvalsRes] = await Promise.all([
          runtimeApi.getCodingSession(sessionId!),
          runtimeApi.listToolApprovals(sessionId!),
        ]);

        if (!isMounted) return;
        setSession(sessionRes);
        setApprovals(approvalsRes);

        // Start SSE events subscription
        if (eventSourceCleanupRef.current) {
          eventSourceCleanupRef.current();
        }

        const cleanup = runtimeApi.subscribeCodingEvents(
          sessionId!,
          0,
          (event: CodingStreamEvent) => {
            if (!isMounted) return;
            setEvents((prev) => {
              if (prev.some((e) => e.seq === event.seq)) return prev;
              return [...prev, event].sort((a, b) => a.seq - b.seq);
            });

            // If approval required event, refresh approvals
            if (
              event.type === "coding.approval_required" ||
              event.type === "coding.approval_resolved"
            ) {
              runtimeApi.listToolApprovals(sessionId!).then((apps) => {
                if (isMounted) setApprovals(apps);
              });
            }

            // If terminal event, refresh full session snapshot for diffs
            if (
              event.type === "coding.session_finished" ||
              event.type === "coding.session_failed" ||
              event.type === "coding.session_cancelled"
            ) {
              runtimeApi.getCodingSession(sessionId!).then((updated) => {
                if (isMounted) setSession(updated);
              });
            }
          },
          (_err) => {
            // Reconnect handled by browser EventSource
          },
        );

        eventSourceCleanupRef.current = cleanup;
      } catch (err) {
        if (isMounted) {
          setErrorBanner(
            (err as Error).message || "Failed to load coding session",
          );
        }
      }
    }

    loadSession();

    return () => {
      isMounted = false;
      if (eventSourceCleanupRef.current) {
        eventSourceCleanupRef.current();
        eventSourceCleanupRef.current = null;
      }
    };
  }, [sessionId]);

  // Handle Tool Approval decision
  const handleDecideApproval = async (
    approvalId: string,
    decision: "approve" | "deny",
  ) => {
    try {
      const updated = await runtimeApi.decideToolApproval(approvalId, decision);
      setApprovals((prev) =>
        prev.map((a) => (a.id === approvalId ? updated : a)),
      );
      // Refresh session state
      if (sessionId) {
        const s = await runtimeApi.getCodingSession(sessionId);
        setSession(s);
      }
    } catch (err) {
      setErrorBanner(
        (err as Error).message || "Failed to submit approval decision",
      );
      throw err;
    }
  };

  // Cancel active session
  const handleCancelSession = async () => {
    if (!sessionId) return;
    try {
      await runtimeApi.cancelCodingSession(sessionId);
      const s = await runtimeApi.getCodingSession(sessionId);
      setSession(s);
    } catch (err) {
      setErrorBanner((err as Error).message || "Failed to cancel session");
    }
  };

  // Stop all coding sessions
  const handleStopAll = async () => {
    try {
      await runtimeApi.stopAllCodingSessions();
      if (sessionId) {
        const s = await runtimeApi.getCodingSession(sessionId);
        setSession(s);
      }
    } catch (err) {
      setErrorBanner((err as Error).message || "Failed to stop all sessions");
    }
  };

  // Capabilities & Authorization Gates
  const buildCapability = capabilities?.capabilities?.find(
    (c) => c.name === "build",
  );
  const isBuildAvailable = buildCapability?.available ?? false;
  const isAccountAuthorized = Boolean(
    connection?.connected &&
      connection?.authorized &&
      connection?.plan_usage_authorized,
  );
  const canLaunchTask = isBuildAvailable && isAccountAuthorized;

  // Create new coding session
  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (missionId && (!sourceMission || sourceError)) return;
    if (!selectedRepo) {
      setErrorBanner("Please select or register a repository first");
      return;
    }
    if (!canLaunchTask) {
      if (!isAccountAuthorized) {
        setErrorBanner(
          "ChatGPT subscription connection required before launching coding tasks.",
        );
      } else if (!isBuildAvailable) {
        setErrorBanner(
          buildCapability?.reason ||
            "Official Codex CLI is not available on PATH.",
        );
      }
      return;
    }
    if (!taskPrompt.trim()) return;

    setIsSubmittingSession(true);
    setErrorBanner(null);

    try {
      const newSession = await runtimeApi.createCodingSession({
        repository_id: selectedRepo.id,
        task: taskPrompt.trim(),
        model: taskModel,
        mode: taskMode,
        ...(sourceMission?.current_plan
          ? { source_plan_id: sourceMission.current_plan.id }
          : {}),
      });

      setIsSubmittingSession(false);
      setNewSessionOpen(false);
      setTaskPrompt("");
      navigate(`/app/build/${newSession.id}`);
    } catch (err) {
      setIsSubmittingSession(false);
      const apiErr = err as { code?: string; message: string };
      setErrorBanner(apiErr.message || "Failed to create coding session");
    }
  };

  // Register local repository
  const handleRegisterRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoPathInput.trim()) return;

    try {
      const newRepo = await runtimeApi.createRepository(repoPathInput.trim());
      setRepositories((prev) => [...prev, newRepo]);
      setSelectedRepo(newRepo);
      setRegisterRepoOpen(false);
      setRepoPathInput("");
    } catch (err) {
      setErrorBanner((err as Error).message || "Failed to register repository");
    }
  };

  const pendingApproval = approvals.find((a) => a.state === "PENDING") || null;
  const resolvedApprovals = approvals.filter((a) => a.state !== "PENDING");

  // Approval terminal command
  const approvalCommand = selectedRepo
    ? `uv run python -m daftar_api.runtime_cli approve-repository ${selectedRepo.id}`
    : "";

  const handleCopyApprovalCommand = () => {
    if (!approvalCommand) return;
    navigator.clipboard.writeText(approvalCommand);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

  const handleCopyWorktreePath = () => {
    if (!session?.workspace_path) return;
    navigator.clipboard.writeText(session.workspace_path);
    setCopiedWorktree(true);
    setTimeout(() => setCopiedWorktree(false), 2000);
  };

  // Extract commands and test outputs from events
  const commandAndTestEvents = events.filter((e) =>
    [
      "coding.command_started",
      "coding.command_completed",
      "coding.test_started",
      "coding.test_completed",
    ].includes(e.type),
  );

  return (
    <div className="build-workspace flex-1 flex flex-col min-w-0 h-full bg-studio-paper text-studio-ink font-sans selection:bg-studio-yellow selection:text-studio-ink overflow-hidden">
      {/* 1. Top Ivory Header Banner matching Reference 02 */}
      <header className="bg-studio-paper text-studio-ink border-b border-studio-line px-5 sm:px-6 py-4 shrink-0 select-none">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-studio-ink flex items-center gap-2">
              <span>{session ? session.task : "Build"}</span>
            </h1>
          </div>
        </div>

        {/* Secondary Control Strip */}
        <div className="mt-4 pt-3 border-t border-studio-line flex flex-wrap items-center justify-between gap-3 text-xs">
          {/* Left Badges */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Repository Selector Dropdown */}
            {session && (
              <div className="relative">
                <StudioSelect
                  aria-label="Target repository"
                  value={selectedRepo?.id || ""}
                  onValueChange={(value) => {
                    const r = repositories.find((x) => x.id === value);
                    if (r) setSelectedRepo(r);
                  }}
                  className="appearance-none bg-white hover:bg-studio-surface border border-studio-line text-xs font-mono font-medium text-studio-ink py-1.5 pl-3 pr-8 rounded-lg cursor-pointer focus:outline-none focus:border-studio-ink transition-colors shadow-xs"
                >
                  {repositories.length > 0 ? (
                    repositories.map((repo) => (
                      <option key={repo.id} value={repo.id}>
                        repo / {repo.display_name}{" "}
                        {repo.write_approved ? "" : "(read-only)"}
                      </option>
                    ))
                  ) : (
                    <option value="">No repositories registered</option>
                  )}
                </StudioSelect>
              </div>
            )}

            {/* Isolated Worktree Pill */}
            <div className="px-3 py-1 rounded-lg bg-white border border-studio-line flex items-center gap-1.5 font-mono text-[11px] text-studio-muted shadow-xs">
              <GitBranch className="w-3.5 h-3.5 text-studio-muted" />
              <span className="font-bold text-studio-ink">
                isolated worktree
              </span>
              {session?.workspace_path && (
                <span className="truncate max-w-[180px] text-studio-muted hidden md:inline">
                  {session.workspace_path}
                </span>
              )}
              {session?.workspace_path && (
                <button
                  type="button"
                  onClick={handleCopyWorktreePath}
                  className="hover:text-studio-ink transition-colors"
                  title="Copy worktree path"
                >
                  {copiedWorktree ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                </button>
              )}
            </div>

            {/* Account Authorization Pill */}
            <div
              className="px-2.5 py-1 rounded-lg bg-white border border-studio-line text-xs font-mono flex items-center gap-1.5 shadow-xs"
              title={
                isAccountAuthorized
                  ? "ChatGPT Plan Authorized"
                  : "ChatGPT Authorization Required"
              }
            >
              <span
                className={`w-2 h-2 rounded-full ${isAccountAuthorized ? "bg-emerald-500" : "bg-amber-500"}`}
              />
              <span className="text-[11px] text-studio-ink">
                {isAccountAuthorized
                  ? connection?.active_account?.display_name ||
                    "ChatGPT Connected"
                  : "Auth Required"}
              </span>
            </div>

            {/* Codex CLI Status if Unavailable */}
            {!isBuildAvailable && (
              <div
                className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-300 text-xs font-mono text-rose-800 flex items-center gap-1.5"
                title={
                  buildCapability?.reason ||
                  "Official Codex CLI is not installed"
                }
              >
                <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                <span className="text-[11px] font-bold">Codex Unavailable</span>
              </div>
            )}
          </div>

          {/* Right Status Controls & Actions */}
          <div className="flex items-center gap-2.5 flex-wrap">
            {session ? (
              <>
                {/* Status Pill */}
                <div
                  className={`px-2.5 py-1 rounded-lg flex items-center gap-1.5 font-mono text-[11px] font-bold shadow-xs ${
                    session.state === "WAITING_FOR_APPROVAL"
                      ? "bg-amber-100 border border-amber-300 text-amber-900 animate-pulse"
                      : session.state === "RUNNING"
                        ? "bg-studio-paper text-studio-ink"
                        : session.state === "COMPLETED"
                          ? "bg-emerald-100 border border-emerald-300 text-emerald-900"
                          : session.state === "FAILED"
                            ? "bg-rose-100 border border-rose-300 text-rose-900"
                            : "bg-white border border-studio-line text-studio-muted"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      session.state === "WAITING_FOR_APPROVAL"
                        ? "bg-amber-500"
                        : session.state === "RUNNING"
                          ? "bg-studio-yellow animate-pulse"
                          : session.state === "COMPLETED"
                            ? "bg-emerald-500"
                            : "bg-rose-500"
                    }`}
                  />
                  <span>
                    {session.state === "WAITING_FOR_APPROVAL"
                      ? "Awaiting approval"
                      : session.state.toLowerCase()}
                  </span>
                </div>

                {/* Mode Pill */}
                <span className="px-2.5 py-1 rounded-lg bg-white border border-studio-line font-mono text-[11px] text-studio-muted shadow-xs">
                  {session.mode === "workspace_write"
                    ? "workspace write"
                    : "read only"}
                </span>

                {/* Stop Session Button */}
                {(session.state === "RUNNING" ||
                  session.state === "WAITING_FOR_APPROVAL" ||
                  session.state === "CREATED") && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCancelSession}
                      className="px-2.5 py-1 rounded-lg bg-white border border-studio-line hover:bg-rose-50 text-rose-700 flex items-center gap-1.5 font-mono text-[11px] font-bold transition-colors shadow-xs"
                      title="Stop session"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Stop session</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleStopAll}
                      className="px-2 py-1 rounded-lg bg-white border border-studio-line hover:bg-rose-50 text-rose-700 flex items-center gap-1 font-mono text-[11px] transition-colors shadow-xs"
                      title="Emergency stop all active coding sessions"
                    >
                      <OctagonX className="w-3 h-3" />
                      <span className="hidden sm:inline">Stop all</span>
                    </button>
                  </div>
                )}
              </>
            ) : null}

            {session && (
              <>
                {/* Add Repo Button */}
                <button
                  type="button"
                  onClick={() => setRegisterRepoOpen(true)}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-studio-surface border border-studio-line text-xs font-medium text-studio-muted hover:text-studio-ink transition-colors shadow-xs"
                  title="Register a local git repository"
                >
                  + Add Repo
                </button>

                {/* New Session Button matching Reference 02 / 03 */}
                <button
                  type="button"
                  onClick={() => setNewSessionOpen(true)}
                  className="px-3.5 py-1.5 rounded-lg bg-studio-yellow hover:bg-studio-yellow text-studio-ink text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[3]" />
                  <span>New session</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Read-Only / Approval Notice Banner */}
        {selectedRepo && !selectedRepo.write_approved && (
          <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs flex flex-col md:flex-row md:items-center justify-between gap-2.5 shadow-xs">
            <div className="flex items-center gap-2 text-amber-900">
              <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600" />
              <span>
                <strong>Read-only mode:</strong> This repository is registered
                but not authorized for writes. To allow workspace modifications,
                approve it locally:
              </span>
            </div>
            <div className="flex items-center gap-2">
              <code className="px-2.5 py-1 rounded-lg bg-white border border-amber-200 text-amber-900 font-mono text-[11px] select-all shadow-2xs">
                {approvalCommand}
              </code>
              <button
                type="button"
                onClick={handleCopyApprovalCommand}
                className="px-2 py-1 rounded-lg bg-amber-200 hover:bg-amber-300 text-amber-900 text-xs font-bold flex items-center gap-1 transition-colors shrink-0"
              >
                {copiedCmd ? (
                  <Check className="w-3 h-3 text-emerald-700" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copiedCmd ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Error Banner */}
      {errorBanner && (
        <div className="bg-rose-50/90 border-b border-rose-800 px-5 py-2.5 text-xs text-rose-700 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-xs text-rose-700 hover:text-studio-ink underline ml-3"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Technical Canvas Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden p-3.5 lg:p-4 gap-3 lg:gap-4 min-w-0 bg-studio-paper">
        {!session ? (
          /* ========================================================================= */
          /* HONEST WORKBENCH OVERVIEW (When No Session Is Active)                     */
          /* No fake diffs, no fake code, no fabricated tests. Clean workbench status. */
          /* ========================================================================= */
          <div className="build-launch-canvas">
            <section className="build-launch-sheet">
              <div className="build-sheet-tabs" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
              <div className="build-sheet-content">
                <h2>Start a build</h2>
                <div className="build-repository-picker">
                  <label htmlFor="build-empty-repository">Repository</label>
                  <StudioSelect
                    id="build-empty-repository"
                    value={selectedRepo?.id || ""}
                    onValueChange={(value) => {
                      const repository = repositories.find(
                        (item) => item.id === value,
                      );
                      if (repository) setSelectedRepo(repository);
                    }}
                  >
                    {!repositories.length && (
                      <option value="">No repositories registered</option>
                    )}
                    {repositories.map((repository) => (
                      <option key={repository.id} value={repository.id}>
                        {repository.display_name}
                      </option>
                    ))}
                  </StudioSelect>
                </div>
                <button
                  type="button"
                  className="studio-button button-blue"
                  onClick={() => setNewSessionOpen(true)}
                >
                  <Play size={16} />
                  New build
                </button>
                <button
                  type="button"
                  className="build-add-repository"
                  onClick={() => setRegisterRepoOpen(true)}
                >
                  <Plus size={15} />
                  Add repository
                </button>
              </div>
            </section>
            <div className="build-toolbox-art">
              <img src="/assets/studio/build-toolbox.webp" alt="" />
            </div>
          </div>
        ) : (
          /* ========================================================================= */
          /* ACTIVE SESSION 3-COLUMN COCKPIT (Matching Reference 02)                   */
          /* Flexible & collapsible: Timeline, Diff Workbench, Operator Control       */
          /* ========================================================================= */
          <ResizablePanels
            className="flex-1 min-h-0"
            showLeft={timelineOpen}
            defaultLeftWidth={280}
            minLeftWidth={220}
            maxLeftWidth={380}
            leftPanel={
              <div className="build-event-pane h-full bg-studio-paper border border-studio-line rounded-2xl flex flex-col overflow-hidden shadow-sm">
                <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
                  <BuildEventTimeline
                    events={events}
                    latestSeq={session?.next_seq}
                  />
                </div>
              </div>
            }
            centerPanel={
              <div className="build-console-pane h-full bg-studio-paper border border-studio-line rounded-2xl flex flex-col min-w-0 overflow-hidden shadow-sm">
                {/* Tabs Toolbar with Timeline / Inspector Collapse Controls */}
                <div className="px-4 py-2 border-b border-studio-line flex items-center justify-between bg-studio-paper select-none shrink-0">
                  <div className="flex items-center gap-1.5 text-xs">
                    {/* Timeline Toggle Button */}
                    <button
                      type="button"
                      onClick={() => setTimelineOpen((prev) => !prev)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors flex items-center gap-1 ${
                        timelineOpen
                          ? "text-studio-muted hover:text-studio-ink"
                          : "bg-studio-paper text-studio-blue font-bold"
                      }`}
                      title={
                        timelineOpen ? "Collapse timeline" : "Expand timeline"
                      }
                    >
                      <PanelLeft className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Timeline</span>
                    </button>

                    <div className="h-4 w-[1px] bg-studio-surface mx-1" />

                    {/* Changes Tab */}
                    <button
                      type="button"
                      aria-pressed={activeTab === "changes"}
                      onClick={() => setActiveTab("changes")}
                      className={`px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
                        activeTab === "changes"
                          ? "bg-studio-paper text-studio-ink font-bold"
                          : "text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      <FileCode className="w-3.5 h-3.5 text-studio-blue" />
                      <span>
                        Changes {session.diff_stat ? "(modified)" : ""}
                      </span>
                    </button>

                    {/* Tests & Commands Tab */}
                    <button
                      type="button"
                      aria-pressed={activeTab === "tests"}
                      onClick={() => setActiveTab("tests")}
                      className={`px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
                        activeTab === "tests"
                          ? "bg-studio-paper text-studio-ink font-bold"
                          : "text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      <span>
                        Tests & Commands ({commandAndTestEvents.length})
                      </span>
                    </button>

                    {/* Details Tab */}
                    <button
                      type="button"
                      aria-pressed={activeTab === "session"}
                      onClick={() => setActiveTab("session")}
                      className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                        activeTab === "session"
                          ? "bg-studio-paper text-studio-ink font-bold"
                          : "text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      Details
                    </button>
                  </div>

                  {/* Right Inspector Toggle Button */}
                  <button
                    type="button"
                    onClick={() => setInspectorOpen((prev) => !prev)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors flex items-center gap-1 ${
                      inspectorOpen
                        ? "text-studio-muted hover:text-studio-ink"
                        : "bg-studio-paper text-studio-blue font-bold"
                    }`}
                    title={
                      inspectorOpen ? "Collapse inspector" : "Expand inspector"
                    }
                  >
                    <span className="hidden sm:inline">Inspector</span>
                    <PanelRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Tab Contents */}
                <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-4 space-y-4">
                  {activeTab === "changes" && (
                    <div className="space-y-4 flex-1 flex flex-col min-h-0">
                      {/* Unified Diff Viewer */}
                      <DiffViewer
                        diffText={session.diff_text || null}
                        diffStat={session.diff_stat || null}
                        className="flex-1 min-h-[300px]"
                      />

                      {/* Evidence / Test Output console matching Reference 02 / 03 */}
                      <div className="rounded-2xl bg-studio-paper border border-studio-line p-4 font-mono text-xs shrink-0">
                        <div className="flex items-center justify-between pb-2 mb-2 border-b border-studio-line select-none">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-studio-muted">
                            Evidence / Test Output
                          </span>
                        </div>

                        <div className="space-y-1.5 max-h-40 overflow-y-auto leading-relaxed select-text text-[11px]">
                          {commandAndTestEvents.length > 0 ? (
                            commandAndTestEvents.map((e, idx) => {
                              const item =
                                (e.payload?.item as Record<string, unknown>) ||
                                {};
                              const cmd = item.command
                                ? Array.isArray(item.command)
                                  ? item.command.join(" ")
                                  : String(item.command)
                                : "";
                              return (
                                <div key={idx} className="text-studio-ink">
                                  <span className="text-studio-blue font-bold">
                                    ${" "}
                                  </span>
                                  <span className="font-semibold">{cmd}</span>
                                  {Boolean(item.output) && (
                                    <pre className="text-studio-muted pl-3 whitespace-pre-wrap mt-0.5 overflow-x-auto">
                                      {String(item.output)}
                                    </pre>
                                  )}
                                </div>
                              );
                            })
                          ) : (
                            <div className="text-studio-muted italic">
                              {pendingApproval
                                ? `> Awaiting explicit operator approval for ${pendingApproval.request_method}`
                                : "> No command execution records yet"}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === "tests" && (
                    <div className="rounded-2xl bg-studio-paper border border-studio-line p-4 space-y-3 font-mono text-xs flex-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-studio-muted mb-2 select-none">
                        Executed Subprocesses ({commandAndTestEvents.length})
                      </div>
                      {commandAndTestEvents.length === 0 ? (
                        <div className="text-studio-muted py-8 text-center">
                          No tests or commands executed yet
                        </div>
                      ) : (
                        commandAndTestEvents.map((evt, idx) => {
                          const item =
                            (evt.payload?.item as Record<string, unknown>) ||
                            {};
                          const cmd = item.command
                            ? Array.isArray(item.command)
                              ? item.command.join(" ")
                              : String(item.command)
                            : "";
                          return (
                            <div
                              key={idx}
                              className="p-3 rounded-xl bg-studio-paper border border-studio-line"
                            >
                              <div className="flex items-center justify-between text-[11px] mb-1">
                                <span className="font-bold text-studio-blue">
                                  $ {cmd}
                                </span>
                                <span className="text-studio-muted">
                                  {new Date(
                                    evt.occurred_at,
                                  ).toLocaleTimeString()}
                                </span>
                              </div>
                              {Boolean(item.output) && (
                                <pre className="text-[11px] text-studio-muted whitespace-pre-wrap mt-2 overflow-x-auto">
                                  {String(item.output)}
                                </pre>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}

                  {activeTab === "session" && (
                    <div className="rounded-2xl bg-studio-paper border border-studio-line p-5 space-y-4 text-xs flex-1">
                      <div className="space-y-2.5 font-mono">
                        <div className="flex justify-between py-1.5 border-b border-studio-line">
                          <span className="text-studio-muted">Session ID</span>
                          <span className="text-studio-ink">{session.id}</span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-studio-line">
                          <span className="text-studio-muted">Task</span>
                          <span className="text-studio-ink text-right max-w-sm truncate">
                            {session.task}
                          </span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-studio-line">
                          <span className="text-studio-muted">Model</span>
                          <span className="text-studio-blue">
                            {session.model}
                          </span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-studio-line">
                          <span className="text-studio-muted">
                            Workspace Path
                          </span>
                          <span className="text-studio-ink text-right truncate max-w-sm">
                            {session.workspace_path ||
                              "Detached isolated worktree"}
                          </span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-studio-line">
                          <span className="text-studio-muted">
                            Inference Turns
                          </span>
                          <span className="text-studio-ink">
                            {session.inference_turns}
                          </span>
                        </div>
                        {session.final_message && (
                          <div className="pt-2">
                            <span className="text-studio-muted block mb-1">
                              Final Agent Message:
                            </span>
                            <div className="p-3 rounded-xl bg-studio-paper border border-studio-line text-studio-ink font-sans whitespace-pre-wrap leading-relaxed">
                              {session.final_message}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            }
            showRight={inspectorOpen || Boolean(pendingApproval)}
            defaultRightWidth={340}
            minRightWidth={260}
            maxRightWidth={440}
            rightPanel={
              <div className="h-full flex flex-col overflow-y-auto">
                <OperatorControlPanel
                  pendingApproval={pendingApproval}
                  resolvedApprovals={resolvedApprovals}
                  mode={session?.mode || taskMode}
                  onDecide={handleDecideApproval}
                />
              </div>
            }
          />
        )}
      </div>

      {/* Modal 1: Launch New Coding Session */}
      {newSessionOpen && (
        <StudioDialog
          label="New build"
          onClose={() => setNewSessionOpen(false)}
          busy={isSubmittingSession}
        >
          <div className="w-full max-w-lg rounded-2xl bg-studio-paper border border-studio-line shadow-2xl p-6">
            <h3 className="text-lg font-bold text-studio-ink mb-1">
              New build
            </h3>
            <p className="text-xs text-studio-muted mb-4">
              Codex will execute strictly inside an isolated worktree with
              network tools disabled.
            </p>

            <form onSubmit={handleCreateSession} className="space-y-4">
              {missionId &&
                (sourceError ? (
                  <p role="alert" className="text-sm text-red-700">
                    {sourceError}
                  </p>
                ) : sourceMission ? (
                  <Link
                    className="subsection-link"
                    to={`/app/projects/${sourceMission.run.project_id}/missions/${sourceMission.run.id}`}
                  >
                    {sourceMission.run.title || "Approved mission"} · Plan{" "}
                    {sourceMission.current_plan?.version}
                  </Link>
                ) : (
                  <p role="status">Loading approved plan…</p>
                ))}
              {/* Repository */}
              <div>
                <label className="block text-xs font-bold text-studio-muted uppercase tracking-wider mb-1">
                  Target Repository
                </label>
                <StudioSelect
                  aria-label="Target repository"
                  value={selectedRepo?.id || ""}
                  onValueChange={(value) => {
                    const r = repositories.find((x) => x.id === value);
                    if (r) setSelectedRepo(r);
                  }}
                  className="w-full bg-studio-paper border border-studio-line rounded-lg px-3 py-2 text-xs text-studio-ink focus:outline-none focus:border-studio-blue"
                >
                  {!repositories.length && (
                    <option value="" disabled>
                      No repositories registered
                    </option>
                  )}
                  {repositories.map((repo) => (
                    <option key={repo.id} value={repo.id}>
                      {repo.display_name} ({repo.canonical_path}){" "}
                      {repo.write_approved
                        ? "✓ write-approved"
                        : "⚠ read-only"}
                    </option>
                  ))}
                </StudioSelect>
              </div>

              {/* Task description */}
              <div>
                <label className="block text-xs font-bold text-studio-muted uppercase tracking-wider mb-1">
                  Task
                </label>
                <textarea
                  aria-label="Task specification"
                  rows={3}
                  value={taskPrompt}
                  onChange={(e) => setTaskPrompt(e.target.value)}
                  placeholder="e.g. Add a health-check endpoint with automated pytest verification..."
                  className="w-full bg-studio-paper border border-studio-line rounded-lg p-3 text-xs text-studio-ink placeholder-studio-muted focus:outline-none focus:border-studio-blue resize-none"
                  required
                />
              </div>

              {/* Model */}
              <div>
                <label className="block text-xs font-bold text-studio-muted uppercase tracking-wider mb-1">
                  Model
                </label>
                <StudioSelect
                  aria-label="Build model"
                  value={taskModel}
                  onValueChange={setTaskModel}
                  className="w-full bg-studio-paper border border-studio-line rounded-lg px-3 py-2 text-xs text-studio-ink focus:outline-none focus:border-studio-blue font-mono cursor-pointer"
                  required
                >
                  {models.length > 0 ? (
                    models.map((m) => (
                      <option key={m.slug} value={m.slug}>
                        {m.display_name}
                      </option>
                    ))
                  ) : (
                    <option value="">No models available from provider</option>
                  )}
                </StudioSelect>
              </div>

              {/* Mode Toggle */}
              <div>
                <label className="block text-xs font-bold text-studio-muted uppercase tracking-wider mb-1">
                  Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTaskMode("workspace_write")}
                    className={`p-2.5 rounded-lg border text-xs text-left transition-all ${
                      taskMode === "workspace_write"
                        ? "bg-studio-paper border-studio-blue text-studio-ink"
                        : "bg-studio-paper border-studio-line text-studio-muted"
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <span>Workspace Write</span>
                      {selectedRepo?.write_approved ? (
                        <span className="text-[10px] text-emerald-700">
                          ✓ approved
                        </span>
                      ) : (
                        <span className="text-[10px] text-amber-700">
                          ⚠ requires cli
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-studio-muted mt-0.5">
                      Isolated detached worktree
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTaskMode("read_only")}
                    className={`p-2.5 rounded-lg border text-xs text-left transition-all ${
                      taskMode === "read_only"
                        ? "bg-studio-paper border-studio-blue text-studio-ink"
                        : "bg-studio-paper border-studio-line text-studio-muted"
                    }`}
                  >
                    <div className="font-bold">Read Only</div>
                    <div className="text-[11px] text-studio-muted mt-0.5">
                      Inspect without edits
                    </div>
                  </button>
                </div>
              </div>

              {/* Prerequisite Alert if not authorized or CLI unavailable */}
              {!canLaunchTask && (
                <div className="p-3 rounded-lg bg-amber-50/40 border border-amber-800/60 text-xs space-y-1.5 text-amber-700">
                  <div className="flex items-center gap-2 font-bold text-amber-700">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>Prerequisites Required</span>
                  </div>
                  {!isAccountAuthorized && (
                    <p className="text-[11px] text-studio-muted leading-relaxed">
                      • ChatGPT plan subscription must be authorized via
                      official OAuth before launching Codex sessions.
                    </p>
                  )}
                  {!isBuildAvailable && (
                    <p className="text-[11px] text-studio-muted leading-relaxed">
                      •{" "}
                      {buildCapability?.reason ||
                        "Official Codex CLI is not available on PATH."}
                    </p>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-studio-line">
                <button
                  type="button"
                  disabled={isSubmittingSession}
                  onClick={() => setNewSessionOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-studio-muted hover:text-studio-ink transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    !canLaunchTask ||
                    isSubmittingSession ||
                    !taskPrompt.trim() ||
                    Boolean(missionId && (!sourceMission || sourceError)) ||
                    !taskModel
                  }
                  className="px-5 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow text-studio-ink text-xs font-bold transition-all shadow-md disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isSubmittingSession ? "Initializing..." : "Launch Session"}
                </button>
              </div>
            </form>
          </div>
        </StudioDialog>
      )}

      {/* Modal 2: Register Local Repository */}
      {registerRepoOpen && (
        <StudioDialog
          label="Add repository"
          onClose={() => setRegisterRepoOpen(false)}
        >
          <div className="w-full max-w-md rounded-2xl bg-studio-paper border border-studio-line shadow-2xl p-6">
            <h3 className="text-lg font-bold text-studio-ink mb-1">
              Add repository
            </h3>

            <form onSubmit={handleRegisterRepo} className="space-y-4">
              <div>
                <label
                  htmlFor="repository-path"
                  className="block text-xs font-bold text-studio-muted uppercase tracking-wider mb-1"
                >
                  Repository path
                </label>
                <input
                  type="text"
                  id="repository-path"
                  value={repoPathInput}
                  onChange={(e) => setRepoPathInput(e.target.value)}
                  placeholder="/Users/username/projects/my-repo"
                  className="w-full bg-studio-paper border border-studio-line rounded-lg px-3 py-2 text-xs text-studio-ink focus:outline-none focus:border-studio-blue font-mono"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-studio-line">
                <button
                  type="button"
                  onClick={() => setRegisterRepoOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-studio-muted hover:text-studio-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!repoPathInput.trim()}
                  className="px-4 py-2 rounded-lg bg-studio-yellow text-studio-ink text-xs font-bold hover:bg-studio-yellow disabled:opacity-40"
                >
                  Register Repository
                </button>
              </div>
            </form>
          </div>
        </StudioDialog>
      )}
    </div>
  );
};
