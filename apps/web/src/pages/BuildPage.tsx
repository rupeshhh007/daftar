import React, { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Play,
  Square,
  Plus,
  GitBranch,
  AlertTriangle,
  Copy,
  Check,
  ShieldAlert,
  ChevronDown,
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
} from "../types";

export const BuildPage: React.FC = () => {
  const { sessionId } = useParams<{ sessionId?: string }>();
  const navigate = useNavigate();

  // State
  const [session, setSession] = useState<CodingSessionResponse | null>(null);
  const [events, setEvents] = useState<CodingStreamEvent[]>([]);
  const [approvals, setApprovals] = useState<ToolApprovalResponse[]>([]);
  const [repositories, setRepositories] = useState<RepositoryResponse[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<RepositoryResponse | null>(null);
  const [connection, setConnection] = useState<ConnectionStatusResponse | null>(null);
  const [capabilities, setCapabilities] = useState<RuntimeCapabilitiesResponse | null>(null);
  const [models, setModels] = useState<ModelChoice[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedWorktree, setCopiedWorktree] = useState(false);

  // Responsive panel states
  const [timelineOpen, setTimelineOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);

  // New session modal & inline task entry state
  const [newSessionOpen, setNewSessionOpen] = useState(false);
  const [taskPrompt, setTaskPrompt] = useState("");
  const [taskMode, setTaskMode] = useState<"workspace_write" | "read_only">("workspace_write");
  const [taskModel, setTaskModel] = useState("");
  const [isSubmittingSession, setIsSubmittingSession] = useState(false);

  // Register repo modal state
  const [registerRepoOpen, setRegisterRepoOpen] = useState(false);
  const [repoPathInput, setRepoPathInput] = useState("");

  // Middle tab state: "changes" | "tests" | "session"
  const [activeTab, setActiveTab] = useState<"changes" | "tests" | "session">("changes");

  const eventSourceCleanupRef = useRef<(() => void) | null>(null);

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
          if (modelsRes.status === "fulfilled" && modelsRes.value.items.length > 0) {
            setModels(modelsRes.value.items);
            setTaskModel(modelsRes.value.items[0].slug);
          }
        }
      } catch (err) {
        if (active) {
          setErrorBanner((err as Error).message || "Failed to initialize runtime");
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
            if (event.type === "coding.approval_required" || event.type === "coding.approval_resolved") {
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
          }
        );

        eventSourceCleanupRef.current = cleanup;
      } catch (err) {
        if (isMounted) {
          setErrorBanner((err as Error).message || "Failed to load coding session");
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
  const handleDecideApproval = async (approvalId: string, decision: "approve" | "deny") => {
    try {
      const updated = await runtimeApi.decideToolApproval(approvalId, decision);
      setApprovals((prev) => prev.map((a) => (a.id === approvalId ? updated : a)));
      // Refresh session state
      if (sessionId) {
        const s = await runtimeApi.getCodingSession(sessionId);
        setSession(s);
      }
    } catch (err) {
      setErrorBanner((err as Error).message || "Failed to submit approval decision");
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
  const buildCapability = capabilities?.capabilities?.find((c) => c.name === "build");
  const isBuildAvailable = buildCapability?.available ?? false;
  const isAccountAuthorized = Boolean(
    connection?.connected && connection?.authorized && connection?.plan_usage_authorized
  );
  const canLaunchTask = isBuildAvailable && isAccountAuthorized;

  // Create new coding session
  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepo) {
      setErrorBanner("Please select or register a repository first");
      return;
    }
    if (!canLaunchTask) {
      if (!isAccountAuthorized) {
        setErrorBanner("ChatGPT subscription connection required before launching coding tasks.");
      } else if (!isBuildAvailable) {
        setErrorBanner(buildCapability?.reason || "Official Codex CLI is not available on PATH.");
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
    ].includes(e.type)
  );

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[#111310] text-[#EDEBE6] font-sans selection:bg-[#D2F832] selection:text-[#111310] overflow-hidden">
      {/* 1. Top Ivory Header Banner matching Reference 02 */}
      <header className="bg-[#F5F1E8] text-[#111310] border-b border-[#DDD9CF] px-5 sm:px-6 py-4 shrink-0 select-none">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-[10px] font-mono font-bold tracking-wider text-[#8C887E] uppercase mb-0.5 flex items-center gap-1.5">
              <span>02 / MAKE IT REAL</span>
              <span className="text-[#DDD9CF]">·</span>
              <span>THE WORKBENCH</span>
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#111310] flex items-center gap-2">
              <span>Build</span>
              <span className="text-[#8C887E]">/</span>
              <span className="text-[#111310]">
                {session ? (session.next_seq !== undefined ? String(session.next_seq).padStart(3, "0") : session.id.slice(-3)) : "001"}
              </span>
            </h1>
          </div>

          {/* Right Typography & Pixel Artwork (Responsive: hides on <=1280 to prevent overlap) */}
          <div className="hidden lg:flex items-center gap-6">
            <div className="text-right">
              <div className="text-[10px] font-mono tracking-widest uppercase text-[#8C887E]">IDEAS</div>
              <div className="text-[10px] font-mono tracking-widest uppercase text-[#8C887E]">CODE</div>
              <div className="text-[10px] font-mono tracking-widest uppercase text-[#8C887E]">TESTS</div>
              <div className="text-[10px] font-mono tracking-widest uppercase text-[#8C887E]">REAL PROGRESS.</div>
            </div>

            <div className="text-left font-mono text-[11px] text-[#6E6B63] border-l border-[#DDD9CF] pl-4">
              <div>"THINK</div>
              <div>BUILD</div>
              <div>SHIP</div>
              <div>REPEAT" —</div>
            </div>

            {/* Pixel Skyline Banner */}
            <div className="w-36 xl:w-44 h-14 rounded-lg overflow-hidden border border-[#DDD9CF] bg-white shrink-0 hidden xl:block shadow-xs">
              <img
                src="/assets/cozy_pixel_office.png"
                alt="Studio skyline"
                className="w-full h-full object-cover pixelated"
              />
            </div>
          </div>
        </div>

        {/* Secondary Control Strip */}
        <div className="mt-4 pt-3 border-t border-[#DDD9CF] flex flex-wrap items-center justify-between gap-3 text-xs">
          {/* Left Badges */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Repository Selector Dropdown */}
            <div className="relative">
              <select
                value={selectedRepo?.id || ""}
                onChange={(e) => {
                  const r = repositories.find((x) => x.id === e.target.value);
                  if (r) setSelectedRepo(r);
                }}
                className="appearance-none bg-white hover:bg-[#F0ECE1] border border-[#DDD9CF] text-xs font-mono font-medium text-[#111310] py-1.5 pl-3 pr-8 rounded-lg cursor-pointer focus:outline-none focus:border-[#111310] transition-colors shadow-xs"
              >
                {repositories.length > 0 ? (
                  repositories.map((repo) => (
                    <option key={repo.id} value={repo.id}>
                      repo / {repo.display_name} {repo.write_approved ? "" : "(read-only)"}
                    </option>
                  ))
                ) : (
                  <option value="">No repositories registered</option>
                )}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-[#8C887E] absolute right-2.5 top-2 pointer-events-none" />
            </div>

            {/* Isolated Worktree Pill */}
            <div className="px-3 py-1 rounded-lg bg-white border border-[#DDD9CF] flex items-center gap-1.5 font-mono text-[11px] text-[#6E6B63] shadow-xs">
              <GitBranch className="w-3.5 h-3.5 text-[#6E6B63]" />
              <span className="font-bold text-[#111310]">isolated worktree</span>
              {session?.workspace_path && (
                <span className="truncate max-w-[180px] text-[#8C887E] hidden md:inline">
                  {session.workspace_path}
                </span>
              )}
              {session?.workspace_path && (
                <button
                  type="button"
                  onClick={handleCopyWorktreePath}
                  className="hover:text-[#111310] transition-colors"
                  title="Copy worktree path"
                >
                  {copiedWorktree ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                </button>
              )}
            </div>

            {/* Account Authorization Pill */}
            <div
              className="px-2.5 py-1 rounded-lg bg-white border border-[#DDD9CF] text-xs font-mono flex items-center gap-1.5 shadow-xs"
              title={isAccountAuthorized ? "ChatGPT Plan Authorized" : "ChatGPT Authorization Required"}
            >
              <span className={`w-2 h-2 rounded-full ${isAccountAuthorized ? "bg-emerald-500" : "bg-amber-500"}`} />
              <span className="text-[11px] text-[#111310]">
                {isAccountAuthorized
                  ? connection?.active_account?.display_name || "ChatGPT Connected"
                  : "Auth Required"}
              </span>
            </div>

            {/* Codex CLI Status if Unavailable */}
            {!isBuildAvailable && (
              <div
                className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-300 text-xs font-mono text-rose-800 flex items-center gap-1.5"
                title={buildCapability?.reason || "Official Codex CLI is not installed"}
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
                      ? "bg-[#111310] text-white"
                      : session.state === "COMPLETED"
                      ? "bg-emerald-100 border border-emerald-300 text-emerald-900"
                      : session.state === "FAILED"
                      ? "bg-rose-100 border border-rose-300 text-rose-900"
                      : "bg-white border border-[#DDD9CF] text-[#6E6B63]"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      session.state === "WAITING_FOR_APPROVAL"
                        ? "bg-amber-500"
                        : session.state === "RUNNING"
                        ? "bg-[#D2F832] animate-pulse"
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

                {/* Execution Mode Pill */}
                <span className="px-2.5 py-1 rounded-lg bg-white border border-[#DDD9CF] font-mono text-[11px] text-[#6E6B63] shadow-xs">
                  {session.mode === "workspace_write" ? "workspace write" : "read only"}
                </span>

                {/* Stop Session Button */}
                {(session.state === "RUNNING" || session.state === "WAITING_FOR_APPROVAL" || session.state === "CREATED") && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCancelSession}
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#DDD9CF] hover:bg-rose-50 text-rose-700 flex items-center gap-1.5 font-mono text-[11px] font-bold transition-colors shadow-xs"
                      title="Stop session"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Stop session</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleStopAll}
                      className="px-2 py-1 rounded-lg bg-white border border-[#DDD9CF] hover:bg-rose-50 text-rose-700 flex items-center gap-1 font-mono text-[11px] transition-colors shadow-xs"
                      title="Emergency stop all active coding sessions"
                    >
                      <OctagonX className="w-3 h-3" />
                      <span className="hidden sm:inline">Stop all</span>
                    </button>
                  </div>
                )}
              </>
            ) : null}

            {/* Add Repo Button */}
            <button
              type="button"
              onClick={() => setRegisterRepoOpen(true)}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#F0ECE1] border border-[#DDD9CF] text-xs font-medium text-[#6E6B63] hover:text-[#111310] transition-colors shadow-xs"
              title="Register a local git repository"
            >
              + Add Repo
            </button>

            {/* New Session Button matching Reference 02 / 03 */}
            <button
              type="button"
              onClick={() => setNewSessionOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-[#D2F832] hover:bg-[#C1E828] text-[#111310] text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 active:scale-95"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
              <span>New session</span>
            </button>
          </div>
        </div>

        {/* Read-Only / Approval Notice Banner */}
        {selectedRepo && !selectedRepo.write_approved && (
          <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs flex flex-col md:flex-row md:items-center justify-between gap-2.5 shadow-xs">
            <div className="flex items-center gap-2 text-amber-900">
              <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600" />
              <span>
                <strong>Read-only mode:</strong> This repository is registered but not authorized for writes. To allow workspace modifications, approve it locally:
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
                {copiedCmd ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                <span>{copiedCmd ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Error Banner */}
      {errorBanner && (
        <div className="bg-rose-950/90 border-b border-rose-800 px-5 py-2.5 text-xs text-rose-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-xs text-rose-300 hover:text-white underline ml-3"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Technical Canvas Area */}
      <div className="flex-1 flex overflow-hidden p-3.5 lg:p-4 gap-3 lg:gap-4 min-w-0 bg-[#111310]">
        {!session ? (
          /* ========================================================================= */
          /* HONEST WORKBENCH OVERVIEW (When No Session Is Active)                     */
          /* No fake diffs, no fake code, no fabricated tests. Clean workbench status. */
          /* ========================================================================= */
          <div className="flex-1 flex flex-col items-center justify-center p-4 overflow-y-auto">
            <div className="w-full max-w-2xl bg-[#161814] border border-[#282B24] rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6 animate-in fade-in duration-200">
              <div className="space-y-1">
                <div className="text-[10px] font-mono font-bold tracking-widest text-[#D2F832] uppercase">
                  02 / CODEX COCKPIT · READY TO BUILD
                </div>
                <h2 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  No active coding session
                </h2>
                <p className="text-xs text-[#8C887E] leading-relaxed">
                  Launch a single controlled Codex session with isolated worktree sandbox and human-in-the-loop approvals. No fictional code, no fake diffs, no fabricated tests.
                </p>
              </div>

              {/* Architecture & Safety Guarantees */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs">
                <div className="p-3.5 rounded-xl bg-[#131511] border border-[#282B24] space-y-1">
                  <div className="font-bold text-[#EDEBE6] flex items-center gap-1.5">
                    <GitBranch className="w-3.5 h-3.5 text-[#D2F832]" />
                    <span>Isolated Worktree</span>
                  </div>
                  <p className="text-[11px] text-[#6E6B63] leading-relaxed">
                    Codex runs in a detached git worktree. Your main branch and working copy are never modified without operator review.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-[#131511] border border-[#282B24] space-y-1">
                  <div className="font-bold text-[#EDEBE6] flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-[#D2F832]" />
                    <span>Operator Gated</span>
                  </div>
                  <p className="text-[11px] text-[#6E6B63] leading-relaxed">
                    Commands, tests, and edits require explicit human decision before execution. Network tools are strictly disabled.
                  </p>
                </div>
              </div>

              {/* Launch Action */}
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-[#282B24]">
                <div className="text-xs text-[#8C887E]">
                  Selected: <span className="font-mono text-[#EDEBE6]">{selectedRepo?.display_name || "None"}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setNewSessionOpen(true)}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#D2F832] hover:bg-[#C1E828] text-[#111310] font-bold text-xs flex items-center justify-center gap-2 shadow-lg active:scale-95 transition-all cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Launch Coding Session</span>
                </button>
              </div>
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
              <div className="h-full bg-[#161814] border border-[#282B24] rounded-2xl flex flex-col overflow-hidden shadow-sm">
                <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
                  <BuildEventTimeline events={events} latestSeq={session?.next_seq} />
                </div>
              </div>
            }
            centerPanel={
              <div className="h-full bg-[#161814] border border-[#282B24] rounded-2xl flex flex-col min-w-0 overflow-hidden shadow-sm">
                {/* Tabs Toolbar with Timeline / Inspector Collapse Controls */}
                <div className="px-4 py-2 border-b border-[#282B24] flex items-center justify-between bg-[#131511] select-none shrink-0">
                  <div className="flex items-center gap-1.5 text-xs">
                    {/* Timeline Toggle Button */}
                    <button
                      type="button"
                      onClick={() => setTimelineOpen((prev) => !prev)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors flex items-center gap-1 ${
                        timelineOpen
                          ? "text-[#8C887E] hover:text-white"
                          : "bg-[#252820] text-[#D2F832] font-bold"
                      }`}
                      title={timelineOpen ? "Collapse timeline" : "Expand timeline"}
                    >
                      <PanelLeft className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Timeline</span>
                    </button>

                    <div className="h-4 w-[1px] bg-[#282B24] mx-1" />

                    {/* Changes Tab */}
                    <button
                      type="button"
                      onClick={() => setActiveTab("changes")}
                      className={`px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
                        activeTab === "changes"
                          ? "bg-[#252820] text-white font-bold"
                          : "text-[#8C887E] hover:text-white"
                      }`}
                    >
                      <FileCode className="w-3.5 h-3.5 text-[#D2F832]" />
                      <span>Changes {session.diff_stat ? "(modified)" : ""}</span>
                    </button>

                    {/* Tests & Commands Tab */}
                    <button
                      type="button"
                      onClick={() => setActiveTab("tests")}
                      className={`px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
                        activeTab === "tests"
                          ? "bg-[#252820] text-white font-bold"
                          : "text-[#8C887E] hover:text-white"
                      }`}
                    >
                      <span>Tests & Commands ({commandAndTestEvents.length})</span>
                    </button>

                    {/* Session Details Tab */}
                    <button
                      type="button"
                      onClick={() => setActiveTab("session")}
                      className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                        activeTab === "session"
                          ? "bg-[#252820] text-white font-bold"
                          : "text-[#8C887E] hover:text-white"
                      }`}
                    >
                      Session Details
                    </button>
                  </div>

                  {/* Right Inspector Toggle Button */}
                  <button
                    type="button"
                    onClick={() => setInspectorOpen((prev) => !prev)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors flex items-center gap-1 ${
                      inspectorOpen
                        ? "text-[#8C887E] hover:text-white"
                        : "bg-[#252820] text-[#D2F832] font-bold"
                    }`}
                    title={inspectorOpen ? "Collapse inspector" : "Expand inspector"}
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
                      <div className="rounded-2xl bg-[#131511] border border-[#282B24] p-4 font-mono text-xs shrink-0">
                        <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#282B24] select-none">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C887E]">
                            Evidence / Test Output
                          </span>
                          <span className="text-[10px] text-[#6E6B63]">Actual tool output only</span>
                        </div>

                        <div className="space-y-1.5 max-h-40 overflow-y-auto leading-relaxed select-text text-[11px]">
                          {commandAndTestEvents.length > 0 ? (
                            commandAndTestEvents.map((e, idx) => {
                              const item = (e.payload?.item as Record<string, unknown>) || {};
                              const cmd = item.command
                                ? Array.isArray(item.command)
                                  ? item.command.join(" ")
                                  : String(item.command)
                                : "";
                              return (
                                <div key={idx} className="text-[#EDEBE6]">
                                  <span className="text-[#D2F832] font-bold">$ </span>
                                  <span className="font-semibold">{cmd}</span>
                                  {Boolean(item.output) && (
                                    <pre className="text-[#8C887E] pl-3 whitespace-pre-wrap mt-0.5 overflow-x-auto">
                                      {String(item.output)}
                                    </pre>
                                  )}
                                </div>
                              );
                            })
                          ) : (
                            <div className="text-[#6E6B63] italic">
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
                    <div className="rounded-2xl bg-[#131511] border border-[#282B24] p-4 space-y-3 font-mono text-xs flex-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#8C887E] mb-2 select-none">
                        Executed Subprocesses ({commandAndTestEvents.length})
                      </div>
                      {commandAndTestEvents.length === 0 ? (
                        <div className="text-[#6E6B63] py-8 text-center">No tests or commands executed yet</div>
                      ) : (
                        commandAndTestEvents.map((evt, idx) => {
                          const item = (evt.payload?.item as Record<string, unknown>) || {};
                          const cmd = item.command
                            ? Array.isArray(item.command)
                              ? item.command.join(" ")
                              : String(item.command)
                            : "";
                          return (
                            <div key={idx} className="p-3 rounded-xl bg-[#181A16] border border-[#282B24]">
                              <div className="flex items-center justify-between text-[11px] mb-1">
                                <span className="font-bold text-[#D2F832]">$ {cmd}</span>
                                <span className="text-[#6E6B63]">{new Date(evt.occurred_at).toLocaleTimeString()}</span>
                              </div>
                              {Boolean(item.output) && (
                                <pre className="text-[11px] text-[#8C887E] whitespace-pre-wrap mt-2 overflow-x-auto">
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
                    <div className="rounded-2xl bg-[#131511] border border-[#282B24] p-5 space-y-4 text-xs flex-1">
                      <h3 className="text-sm font-bold text-[#EDEBE6]">Session Metadata</h3>
                      <div className="space-y-2.5 font-mono">
                        <div className="flex justify-between py-1.5 border-b border-[#20231C]">
                          <span className="text-[#8C887E]">Session ID</span>
                          <span className="text-[#EDEBE6]">{session.id}</span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-[#20231C]">
                          <span className="text-[#8C887E]">Task</span>
                          <span className="text-[#EDEBE6] text-right max-w-sm truncate">{session.task}</span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-[#20231C]">
                          <span className="text-[#8C887E]">Model</span>
                          <span className="text-[#D2F832]">{session.model}</span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-[#20231C]">
                          <span className="text-[#8C887E]">Workspace Path</span>
                          <span className="text-[#EDEBE6] text-right truncate max-w-sm">
                            {session.workspace_path || "Detached isolated worktree"}
                          </span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-[#20231C]">
                          <span className="text-[#8C887E]">Inference Turns</span>
                          <span className="text-[#EDEBE6]">{session.inference_turns}</span>
                        </div>
                        {session.final_message && (
                            <div className="pt-2">
                              <span className="text-[#8C887E] block mb-1">Final Agent Message:</span>
                              <div className="p-3 rounded-xl bg-[#181A16] border border-[#282B24] text-[#EDEBE6] font-sans whitespace-pre-wrap leading-relaxed">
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

      {/* Bottom Status Strip matching Reference 02 */}
      <footer className="bg-[#F5F1E8] text-[#111310] border-t border-[#DDD9CF] px-5 sm:px-6 py-1.5 flex items-center justify-between text-[11px] font-mono shrink-0 select-none">
        <div className="flex items-center gap-3 truncate">
          <span className="font-bold truncate">
            {session ? session.task : "Daftar Codex Engineering Workbench"}
          </span>
          <span className="text-[#DDD9CF]">|</span>
          <span>Session #{session ? (session.next_seq !== undefined ? String(session.next_seq).padStart(3, "0") : session.id.slice(-3)) : "001"}</span>
          <span className="text-[#DDD9CF]">|</span>
          <span className="truncate">
            Workspace: {session?.workspace_path ? session.workspace_path : ".worktrees/codex-sandbox"}
          </span>
          <span className="text-[#DDD9CF]">|</span>
          <span className="text-emerald-700 font-bold">
            Mode: {session?.mode === "workspace_write" ? "Isolated write" : "Read only"}
          </span>
        </div>

        <div className="hidden md:flex items-center gap-3 text-[#6E6B63]">
          <span>FastAPI + Codex</span>
          <span>Strict isolation active</span>
        </div>
      </footer>

      {/* Modal 1: Launch New Coding Session */}
      {newSessionOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-[#161814] border border-[#282B24] shadow-2xl p-6">
            <h3 className="text-lg font-bold text-white mb-1">Launch Controlled Coding Session</h3>
            <p className="text-xs text-[#8C887E] mb-4">
              Codex will execute strictly inside an isolated worktree with network tools disabled.
            </p>

            <form onSubmit={handleCreateSession} className="space-y-4">
              {/* Repository */}
              <div>
                <label className="block text-xs font-bold text-[#8C887E] uppercase tracking-wider mb-1">
                  Target Repository
                </label>
                <select
                  value={selectedRepo?.id || ""}
                  onChange={(e) => {
                    const r = repositories.find((x) => x.id === e.target.value);
                    if (r) setSelectedRepo(r);
                  }}
                  className="w-full bg-[#131511] border border-[#282B24] rounded-lg px-3 py-2 text-xs text-[#EDEBE6] focus:outline-none focus:border-[#D2F832]"
                >
                  {repositories.map((repo) => (
                    <option key={repo.id} value={repo.id}>
                      {repo.display_name} ({repo.canonical_path}) {repo.write_approved ? "✓ write-approved" : "⚠ read-only"}
                    </option>
                  ))}
                </select>
              </div>

              {/* Task description */}
              <div>
                <label className="block text-xs font-bold text-[#8C887E] uppercase tracking-wider mb-1">
                  Task Specification
                </label>
                <textarea
                  rows={3}
                  value={taskPrompt}
                  onChange={(e) => setTaskPrompt(e.target.value)}
                  placeholder="e.g. Add a health-check endpoint with automated pytest verification..."
                  className="w-full bg-[#131511] border border-[#282B24] rounded-lg p-3 text-xs text-[#EDEBE6] placeholder-[#5A5C54] focus:outline-none focus:border-[#D2F832] resize-none"
                  required
                />
              </div>

              {/* Model */}
              <div>
                <label className="block text-xs font-bold text-[#8C887E] uppercase tracking-wider mb-1">
                  Model
                </label>
                <select
                  value={taskModel}
                  onChange={(e) => setTaskModel(e.target.value)}
                  className="w-full bg-[#131511] border border-[#282B24] rounded-lg px-3 py-2 text-xs text-[#EDEBE6] focus:outline-none focus:border-[#D2F832] font-mono cursor-pointer"
                  required
                >
                  {models.length > 0 ? (
                    models.map((m) => (
                      <option key={m.slug} value={m.slug}>
                        {m.display_name} ({m.slug})
                      </option>
                    ))
                  ) : (
                    <option value="">No models available from provider</option>
                  )}
                </select>
              </div>

              {/* Mode Toggle */}
              <div>
                <label className="block text-xs font-bold text-[#8C887E] uppercase tracking-wider mb-1">
                  Execution Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTaskMode("workspace_write")}
                    className={`p-2.5 rounded-lg border text-xs text-left transition-all ${
                      taskMode === "workspace_write"
                        ? "bg-[#252820] border-[#D2F832] text-white"
                        : "bg-[#131511] border-[#282B24] text-[#8C887E]"
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <span>Workspace Write</span>
                      {selectedRepo?.write_approved ? (
                        <span className="text-[10px] text-emerald-400">✓ approved</span>
                      ) : (
                        <span className="text-[10px] text-amber-400">⚠ requires cli</span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#5A5C54] mt-0.5">Isolated detached worktree</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTaskMode("read_only")}
                    className={`p-2.5 rounded-lg border text-xs text-left transition-all ${
                      taskMode === "read_only"
                        ? "bg-[#252820] border-[#D2F832] text-white"
                        : "bg-[#131511] border-[#282B24] text-[#8C887E]"
                    }`}
                  >
                    <div className="font-bold">Read Only</div>
                    <div className="text-[11px] text-[#5A5C54] mt-0.5">Inspect without edits</div>
                  </button>
                </div>
              </div>

              {/* Prerequisite Alert if not authorized or CLI unavailable */}
              {!canLaunchTask && (
                <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-800/60 text-xs space-y-1.5 text-amber-200">
                  <div className="flex items-center gap-2 font-bold text-amber-400">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>Prerequisites Required</span>
                  </div>
                  {!isAccountAuthorized && (
                    <p className="text-[11px] text-[#8C887E] leading-relaxed">
                      • ChatGPT plan subscription must be authorized via official OAuth before launching Codex sessions.
                    </p>
                  )}
                  {!isBuildAvailable && (
                    <p className="text-[11px] text-[#8C887E] leading-relaxed">
                      • {buildCapability?.reason || "Official Codex CLI is not available on PATH."}
                    </p>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#282B24]">
                <button
                  type="button"
                  onClick={() => setNewSessionOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-[#8C887E] hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canLaunchTask || isSubmittingSession || !taskPrompt.trim() || !taskModel}
                  className="px-5 py-2 rounded-lg bg-[#D2F832] hover:bg-[#C1E828] text-[#111310] text-xs font-bold transition-all shadow-md disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isSubmittingSession ? "Initializing..." : "Launch Session"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Register Local Repository */}
      {registerRepoOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-[#161814] border border-[#282B24] shadow-2xl p-6">
            <h3 className="text-lg font-bold text-white mb-1">Register Git Repository</h3>
            <p className="text-xs text-[#8C887E] mb-4">
              Enter the absolute path to a local git repository root.
            </p>

            <form onSubmit={handleRegisterRepo} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#8C887E] uppercase tracking-wider mb-1">
                  Absolute Path
                </label>
                <input
                  type="text"
                  value={repoPathInput}
                  onChange={(e) => setRepoPathInput(e.target.value)}
                  placeholder="/Users/username/projects/my-repo"
                  className="w-full bg-[#131511] border border-[#282B24] rounded-lg px-3 py-2 text-xs text-[#EDEBE6] focus:outline-none focus:border-[#D2F832] font-mono"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#282B24]">
                <button
                  type="button"
                  onClick={() => setRegisterRepoOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-[#8C887E] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!repoPathInput.trim()}
                  className="px-4 py-2 rounded-lg bg-[#D2F832] text-[#111310] text-xs font-bold hover:bg-[#C1E828] disabled:opacity-40"
                >
                  Register Repository
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
