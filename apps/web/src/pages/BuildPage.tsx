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

  // New session modal state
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

  // Capabilities & Authorization Gates
  const buildCapability = capabilities?.capabilities?.find((c) => c.name === "build");
  const isBuildAvailable = buildCapability?.available ?? false;
  const isAccountAuthorized = Boolean(
    connection?.connected && connection?.authorized && connection?.plan_usage_authorized
  );
  const canLaunchTask = isBuildAvailable && isAccountAuthorized;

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
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[#0b0d0f] text-[#edebe6] font-sans selection:bg-[#d2f832] selection:text-[#0b0d0f] overflow-y-auto">
      {/* 1. Header Bar matching Reference 03 */}
      <header className="px-5 py-4 border-b border-[#1e2333] bg-[#0e1017] shrink-0 select-none">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-mono font-bold tracking-wider text-[#d2f832] uppercase mb-0.5">
              02 / MAKE IT REAL
            </div>
            <h1 className="text-2xl font-black font-sans tracking-tight text-white flex items-center gap-2">
              <span>Build</span>
              <span className="text-[#d2f832]">.</span>
            </h1>
            <p className="text-xs text-[#8d93a5] tracking-wide mt-0.5">
              Focused engineering. Real evidence. Human control.
            </p>
          </div>

          {/* Right Header Actions matching Reference 03 */}
          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Repository Selector Dropdown */}
            <div className="relative">
              <select
                value={selectedRepo?.id || ""}
                onChange={(e) => {
                  const r = repositories.find((x) => x.id === e.target.value);
                  if (r) setSelectedRepo(r);
                }}
                className="appearance-none bg-[#141722] hover:bg-[#1b1f2e] border border-[#252c40] text-xs font-mono font-medium text-[#edebe6] py-1.5 pl-3 pr-8 rounded-lg cursor-pointer focus:outline-none focus:border-[#d2f832]/60 transition-colors"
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
              <ChevronDown className="w-3.5 h-3.5 text-[#8d93a5] absolute right-2.5 top-2.5 pointer-events-none" />
            </div>

            {/* Worktree Isolation Pill */}
            <div className="px-2.5 py-1.5 rounded-lg bg-[#141722] border border-[#23293d] text-xs font-mono text-[#8d93a5] flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5 text-[#d2f832]" />
              <span className="text-[11px] text-[#edebe6]">isolated worktree</span>
            </div>

            {/* Account Authorization Pill */}
            <div
              className="px-2.5 py-1.5 rounded-lg bg-[#141722] border border-[#23293d] text-xs font-mono flex items-center gap-1.5"
              title={isAccountAuthorized ? "ChatGPT Plan Authorized" : "ChatGPT Authorization Required"}
            >
              <span className={`w-2 h-2 rounded-full ${isAccountAuthorized ? "bg-emerald-400" : "bg-amber-400"}`} />
              <span className="text-[11px] text-[#edebe6]">
                {isAccountAuthorized
                  ? connection?.active_account?.display_name || "ChatGPT Connected"
                  : "Auth Required"}
              </span>
            </div>

            {/* Codex CLI Status if Unavailable */}
            {!isBuildAvailable && (
              <div
                className="px-2.5 py-1.5 rounded-lg bg-rose-950/60 border border-rose-800/60 text-xs font-mono text-rose-300 flex items-center gap-1.5"
                title={buildCapability?.reason || "Official Codex CLI is not installed"}
              >
                <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                <span className="text-[11px]">Codex Unavailable</span>
              </div>
            )}

            {/* Register Repo Button */}
            <button
              type="button"
              onClick={() => setRegisterRepoOpen(true)}
              className="px-2.5 py-1.5 rounded-lg bg-[#141722] hover:bg-[#1c2234] border border-[#23293d] text-xs font-medium text-[#8d93a5] hover:text-[#edebe6] transition-colors"
              title="Register a local git repository"
            >
              + Add Repo
            </button>

            {/* New Session Button matching Reference 03 (Solid Chartreuse) */}
            <button
              type="button"
              onClick={() => setNewSessionOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-[#d2f832] hover:bg-[#c1e828] text-[#0b0d0f] text-xs font-bold transition-all shadow-md flex items-center gap-1.5 active:scale-95"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>New session</span>
            </button>
          </div>
        </div>

        {/* Read-Only / Approval Notice Banner */}
        {selectedRepo && !selectedRepo.write_approved && (
          <div className="mt-3 p-3 rounded-lg bg-[#1a140c] border border-amber-800/60 text-xs flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0 text-amber-400" />
              <span>
                <strong>Read-only mode:</strong> This repository is registered but not authorized for writes. To allow workspace modifications, approve it locally:
              </span>
            </div>
            <div className="flex items-center gap-2">
              <code className="px-2.5 py-1 rounded bg-[#0c0e14] border border-[#2b2518] text-[#d2f832] font-mono text-[11px] select-all">
                {approvalCommand}
              </code>
              <button
                type="button"
                onClick={handleCopyApprovalCommand}
                className="px-2 py-1 rounded bg-[#2a2212] hover:bg-[#3d3119] text-amber-200 text-xs font-semibold flex items-center gap-1 transition-colors shrink-0"
              >
                {copiedCmd ? <Check className="w-3 h-3 text-[#d2f832]" /> : <Copy className="w-3 h-3" />}
                <span>{copiedCmd ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Error Banner */}
      {errorBanner && (
        <div className="bg-rose-950/80 border-b border-rose-800/80 px-5 py-2.5 text-xs text-rose-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-xs text-rose-300 hover:text-white underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 2. Active Session Status Bar matching Reference 03 */}
      {session ? (
        <div className="px-5 py-3 border-b border-[#1e2333] bg-[#12151e] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0 select-none">
          <div className="flex items-center gap-3 min-w-0">
            {/* Session number badge */}
            <div className="w-8 h-8 rounded-lg bg-[#d2f832] text-[#0b0d0f] font-mono font-black text-sm flex items-center justify-center shrink-0 shadow-sm">
              01
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#edebe6] truncate">
                {session.task}
              </h2>
              <div className="text-[11px] font-mono text-[#5a627a] truncate">
                Model: {session.model} · Session ID: {session.id.slice(0, 8)}...
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Status Pill */}
            <span
              className={`px-2.5 py-1 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                session.state === "WAITING_FOR_APPROVAL"
                  ? "bg-amber-950/80 text-amber-300 border border-amber-600/60 animate-pulse"
                  : session.state === "RUNNING"
                  ? "bg-emerald-950/80 text-emerald-400 border border-emerald-600/60"
                  : session.state === "COMPLETED"
                  ? "bg-emerald-900/60 text-emerald-300 border border-emerald-500/40"
                  : session.state === "FAILED"
                  ? "bg-rose-950/80 text-rose-300 border border-rose-600/60"
                  : "bg-[#1e2333] text-[#8d93a5]"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  session.state === "WAITING_FOR_APPROVAL"
                    ? "bg-amber-400"
                    : session.state === "RUNNING"
                    ? "bg-emerald-400"
                    : session.state === "COMPLETED"
                    ? "bg-emerald-300"
                    : session.state === "FAILED"
                    ? "bg-rose-400"
                    : "bg-gray-400"
                }`}
              />
              <span>
                {session.state === "WAITING_FOR_APPROVAL"
                  ? "Awaiting approval"
                  : session.state.toLowerCase()}
              </span>
            </span>

            {/* Mode Pill */}
            <span className="px-2 py-1 rounded bg-[#181c28] border border-[#252c40] text-[11px] font-mono text-[#8d93a5]">
              {session.mode === "workspace_write" ? "workspace write" : "read only"}
            </span>

            {/* Stop Session Button */}
            {(session.state === "RUNNING" || session.state === "WAITING_FOR_APPROVAL" || session.state === "CREATED") && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCancelSession}
                  className="px-3 py-1 rounded-lg bg-[#25151a] hover:bg-[#381c24] border border-rose-800/60 text-rose-300 text-xs font-semibold transition-colors flex items-center gap-1.5"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop session</span>
                </button>
                <button
                  type="button"
                  onClick={handleStopAll}
                  className="px-2.5 py-1 rounded-lg bg-[#1a1418] hover:bg-[#281b22] border border-rose-900/60 text-rose-400 text-xs font-semibold transition-colors flex items-center gap-1"
                  title="Emergency stop all active coding sessions"
                >
                  <OctagonX className="w-3.5 h-3.5" />
                  <span>Stop all</span>
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="px-5 py-6 border-b border-[#1e2333] bg-[#10121a] flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-base font-bold text-[#edebe6]">No active coding session</h2>
            <p className="text-xs text-[#8d93a5] mt-0.5">
              Launch a single controlled Codex session with isolated worktree sandbox and human-in-the-loop approvals.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setNewSessionOpen(true)}
            className="px-4 py-2 rounded-lg bg-[#d2f832] hover:bg-[#c1e828] text-[#0b0d0f] text-xs font-bold transition-all shadow-md flex items-center gap-1.5 shrink-0"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Launch Coding Session</span>
          </button>
        </div>
      )}

      {/* 3. 3-Column Working Cockpit matching Reference 03 */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 p-5 min-h-0">
        {/* Column 1: ACTIVITY / EVENT LOG (3 cols on lg) */}
        <div className="lg:col-span-3 flex flex-col min-h-0">
          <div className="p-4 rounded-xl bg-[#0e1017] border border-[#1e2333] flex-1 overflow-y-auto">
            <BuildEventTimeline events={events} latestSeq={session?.next_seq} />
          </div>
        </div>

        {/* Column 2: CHANGES, DIFF INSPECTOR & EVIDENCE (6 cols on lg) */}
        <div className="lg:col-span-6 flex flex-col space-y-4 min-h-0">
          {/* Middle Tabs: Changes / Tests / Session */}
          <div className="flex items-center justify-between border-b border-[#1e2333] pb-2 select-none">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("changes")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  activeTab === "changes"
                    ? "bg-[#1c2234] text-[#d2f832] border border-[#2b354e]"
                    : "text-[#8d93a5] hover:text-[#edebe6]"
                }`}
              >
                Changes {session?.diff_stat ? "(modified)" : ""}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("tests")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  activeTab === "tests"
                    ? "bg-[#1c2234] text-[#d2f832] border border-[#2b354e]"
                    : "text-[#8d93a5] hover:text-[#edebe6]"
                }`}
              >
                Tests & Commands ({commandAndTestEvents.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("session")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  activeTab === "session"
                    ? "bg-[#1c2234] text-[#d2f832] border border-[#2b354e]"
                    : "text-[#8d93a5] hover:text-[#edebe6]"
                }`}
              >
                Session Details
              </button>
            </div>

            <div className="text-[10px] font-mono uppercase tracking-wider text-[#5a627a] hidden sm:block">
              COMPARE TO HEAD
            </div>
          </div>

          {/* Tab Content 1: Changes & Diff Viewer */}
          {activeTab === "changes" && (
            <div className="space-y-4">
              <DiffViewer
                diffText={session?.diff_text || null}
                diffStat={session?.diff_stat || null}
              />

              {/* Evidence / Test Output console matching Reference 03 */}
              <div className="rounded-lg bg-[#0c0e14] border border-[#222738] p-3.5 font-mono text-xs">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#1b1f2e] select-none">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#8d93a5]">
                    Evidence / Test Output
                  </span>
                  <span className="text-[10px] text-[#5a627a]">Actual tool output only</span>
                </div>

                <div className="space-y-1.5 max-h-40 overflow-y-auto leading-relaxed select-text text-[11px]">
                  {commandAndTestEvents.length > 0 ? (
                    commandAndTestEvents.map((e, idx) => {
                      const item = (e.payload?.item as Record<string, unknown>) || {};
                      const cmd = item.command ? (Array.isArray(item.command) ? item.command.join(" ") : String(item.command)) : "";
                      return (
                        <div key={idx} className="text-[#edebe6]">
                          <span className="text-[#d2f832]">$ </span>
                          <span>{cmd}</span>
                          {Boolean(item.output) && (
                            <div className="text-[#8d93a5] pl-3 whitespace-pre-wrap mt-0.5">
                              {String(item.output)}
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="text-[#5a627a] italic">
                      {pendingApproval
                        ? `> Awaiting explicit operator approval for ${pendingApproval.request_method}`
                        : "> No command execution records yet"}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Tab Content 2: Tests & Commands list */}
          {activeTab === "tests" && (
            <div className="rounded-xl bg-[#0c0e14] border border-[#1e2333] p-4 space-y-3 font-mono text-xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#8d93a5] mb-2 select-none">
                Executed Subprocesses ({commandAndTestEvents.length})
              </div>
              {commandAndTestEvents.length === 0 ? (
                <div className="text-[#5a627a] py-6 text-center">No tests or commands executed yet</div>
              ) : (
                commandAndTestEvents.map((evt, idx) => {
                  const item = (evt.payload?.item as Record<string, unknown>) || {};
                  const cmd = item.command ? (Array.isArray(item.command) ? item.command.join(" ") : String(item.command)) : "";
                  return (
                    <div key={idx} className="p-3 rounded-lg bg-[#12151e] border border-[#1e2333]">
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="font-bold text-[#d2f832]">$ {cmd}</span>
                        <span className="text-[#5a627a]">{new Date(evt.occurred_at).toLocaleTimeString()}</span>
                      </div>
                      {Boolean(item.output) && (
                        <pre className="text-[11px] text-[#8d93a5] whitespace-pre-wrap mt-2 overflow-x-auto">
                          {String(item.output)}
                        </pre>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Tab Content 3: Session Details */}
          {activeTab === "session" && (
            <div className="rounded-xl bg-[#0c0e14] border border-[#1e2333] p-5 space-y-4 text-xs">
              <h3 className="text-sm font-bold text-[#edebe6]">Session Metadata</h3>
              {session ? (
                <div className="space-y-2.5 font-mono">
                  <div className="flex justify-between py-1 border-b border-[#181c28]">
                    <span className="text-[#8d93a5]">Session ID</span>
                    <span className="text-[#edebe6]">{session.id}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[#181c28]">
                    <span className="text-[#8d93a5]">Task</span>
                    <span className="text-[#edebe6] text-right max-w-sm truncate">{session.task}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[#181c28]">
                    <span className="text-[#8d93a5]">Model</span>
                    <span className="text-[#d2f832]">{session.model}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[#181c28]">
                    <span className="text-[#8d93a5]">Workspace Path</span>
                    <span className="text-[#edebe6] text-right truncate max-w-sm">
                      {session.workspace_path || "Detached isolated worktree"}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[#181c28]">
                    <span className="text-[#8d93a5]">Inference Turns</span>
                    <span className="text-[#edebe6]">{session.inference_turns}</span>
                  </div>
                  {session.final_message && (
                    <div className="pt-2">
                      <span className="text-[#8d93a5] block mb-1">Final Agent Message:</span>
                      <div className="p-3 rounded bg-[#141722] text-[#edebe6] font-sans whitespace-pre-wrap leading-relaxed">
                        {session.final_message}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-[#5a627a]">No active session loaded.</p>
              )}
            </div>
          )}
        </div>

        {/* Column 3: OPERATOR CONTROL (3 cols on lg) */}
        <div className="lg:col-span-3 flex flex-col min-h-0">
          <OperatorControlPanel
            pendingApproval={pendingApproval}
            resolvedApprovals={resolvedApprovals}
            mode={session?.mode || taskMode}
            onDecide={handleDecideApproval}
          />
        </div>
      </div>

      {/* Modal 1: Launch New Coding Session */}
      {newSessionOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-[#12141c] border border-[#262c3e] shadow-2xl p-6">
            <h3 className="text-lg font-bold text-white mb-1">Launch Controlled Coding Session</h3>
            <p className="text-xs text-[#8d93a5] mb-4">
              Codex will execute strictly inside an isolated worktree with network tools disabled.
            </p>

            <form onSubmit={handleCreateSession} className="space-y-4">
              {/* Repository */}
              <div>
                <label className="block text-xs font-bold text-[#8d93a5] uppercase tracking-wider mb-1">
                  Target Repository
                </label>
                <select
                  value={selectedRepo?.id || ""}
                  onChange={(e) => {
                    const r = repositories.find((x) => x.id === e.target.value);
                    if (r) setSelectedRepo(r);
                  }}
                  className="w-full bg-[#171a26] border border-[#2a3045] rounded-lg px-3 py-2 text-xs text-[#edebe6] focus:outline-none focus:border-[#d2f832]"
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
                <label className="block text-xs font-bold text-[#8d93a5] uppercase tracking-wider mb-1">
                  Task Specification
                </label>
                <textarea
                  rows={3}
                  value={taskPrompt}
                  onChange={(e) => setTaskPrompt(e.target.value)}
                  placeholder="e.g. Add a health-check endpoint with automated pytest verification..."
                  className="w-full bg-[#171a26] border border-[#2a3045] rounded-lg p-3 text-xs text-[#edebe6] placeholder-[#5a627a] focus:outline-none focus:border-[#d2f832] resize-none"
                  required
                />
              </div>

              {/* Model */}
              <div>
                <label className="block text-xs font-bold text-[#8d93a5] uppercase tracking-wider mb-1">
                  Model
                </label>
                <select
                  value={taskModel}
                  onChange={(e) => setTaskModel(e.target.value)}
                  className="w-full bg-[#171a26] border border-[#2a3045] rounded-lg px-3 py-2 text-xs text-[#edebe6] focus:outline-none focus:border-[#d2f832] font-mono cursor-pointer"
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
                <label className="block text-xs font-bold text-[#8d93a5] uppercase tracking-wider mb-1">
                  Execution Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTaskMode("workspace_write")}
                    className={`p-2.5 rounded-lg border text-xs text-left transition-all ${
                      taskMode === "workspace_write"
                        ? "bg-[#1c2234] border-[#d2f832] text-white"
                        : "bg-[#171a26] border-[#222738] text-[#8d93a5]"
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
                    <div className="text-[11px] text-[#5a627a] mt-0.5">Isolated detached worktree</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTaskMode("read_only")}
                    className={`p-2.5 rounded-lg border text-xs text-left transition-all ${
                      taskMode === "read_only"
                        ? "bg-[#1c2234] border-[#d2f832] text-white"
                        : "bg-[#171a26] border-[#222738] text-[#8d93a5]"
                    }`}
                  >
                    <div className="font-bold">Read Only</div>
                    <div className="text-[11px] text-[#5a627a] mt-0.5">Inspect without edits</div>
                  </button>
                </div>
              </div>

              {/* Prerequisite Alert if not authorized or CLI unavailable */}
              {!canLaunchTask && (
                <div className="p-3 rounded-lg bg-[#1a140c] border border-amber-800/60 text-xs space-y-1.5 text-amber-200">
                  <div className="flex items-center gap-2 font-bold text-amber-400">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>Prerequisites Required</span>
                  </div>
                  {!isAccountAuthorized && (
                    <p className="text-[11px] text-[#8d93a5] leading-relaxed">
                      • ChatGPT plan subscription must be authorized via official OAuth before launching Codex sessions.
                    </p>
                  )}
                  {!isBuildAvailable && (
                    <p className="text-[11px] text-[#8d93a5] leading-relaxed">
                      • {buildCapability?.reason || "Official Codex CLI is not available on PATH."}
                    </p>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#1e2333]">
                <button
                  type="button"
                  onClick={() => setNewSessionOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-[#8d93a5] hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canLaunchTask || isSubmittingSession || !taskPrompt.trim() || !taskModel}
                  className="px-5 py-2 rounded-lg bg-[#d2f832] hover:bg-[#c1e828] text-[#0b0d0f] text-xs font-bold transition-all shadow-md disabled:opacity-40 disabled:cursor-not-allowed"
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
          <div className="w-full max-w-md rounded-2xl bg-[#12141c] border border-[#262c3e] shadow-2xl p-6">
            <h3 className="text-lg font-bold text-white mb-1">Register Git Repository</h3>
            <p className="text-xs text-[#8d93a5] mb-4">
              Enter the absolute path to a local git repository root.
            </p>

            <form onSubmit={handleRegisterRepo} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#8d93a5] uppercase tracking-wider mb-1">
                  Absolute Path
                </label>
                <input
                  type="text"
                  value={repoPathInput}
                  onChange={(e) => setRepoPathInput(e.target.value)}
                  placeholder="/Users/username/projects/my-repo"
                  className="w-full bg-[#171a26] border border-[#2a3045] rounded-lg px-3 py-2 text-xs text-[#edebe6] focus:outline-none focus:border-[#d2f832] font-mono"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#1e2333]">
                <button
                  type="button"
                  onClick={() => setRegisterRepoOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-[#8d93a5] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!repoPathInput.trim()}
                  className="px-4 py-2 rounded-lg bg-[#d2f832] text-[#0b0d0f] text-xs font-bold hover:bg-[#c1e828] disabled:opacity-40"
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
