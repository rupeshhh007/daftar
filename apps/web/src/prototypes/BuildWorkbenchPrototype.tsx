import React, { useState } from "react";
import { PrototypeSidebar } from "./PrototypeSidebar";
import {
  GitBranch,
  Square,
  Copy,
  Check,
  ChevronDown,
  Maximize2,
  FileCode,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
} from "lucide-react";

export const BuildWorkbenchPrototype: React.FC = () => {
  const [activeTab, setActiveTab] = useState<"files" | "tests" | "commands" | "details">("files");
  const [selectedFile, setSelectedFile] = useState("auth.py");
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [approvalDecision, setApprovalDecision] = useState<"pending" | "approved" | "denied">("pending");

  const handleCopyCommand = () => {
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

  const timelineEvents = [
    {
      time: "10:39",
      title: "Session started",
      desc: "Created isolated worktree",
      badge: "7f3a2c1",
      status: "done",
    },
    {
      time: "10:41",
      title: "Read source",
      desc: "Analyzed existing authentication implementation",
      badge: "3 files",
      status: "done",
      hasAvatar: true,
    },
    {
      time: "10:42",
      title: "Wrote auth.py",
      desc: "Added PKCE flow and secure token storage",
      badge: "+72 -18",
      status: "done",
    },
    {
      time: "10:43",
      title: "Test suite",
      desc: "Running pytest for auth module",
      badge: "12 passed  0 failed",
      status: "done",
    },
    {
      time: "10:45",
      title: "Tool execution",
      desc: "Checked linting and types",
      badge: "ruff  mypy",
      status: "done",
    },
    {
      time: "10:46",
      title: "Awaiting approval",
      desc: "Run test suite with full coverage",
      badge: "uv run pytest",
      status: "awaiting",
    },
  ];

  const changedFiles = [
    {
      folder: "services/api/src/daftar_api",
      files: [
        { name: "auth.py", path: "services/api/src/daftar_api/auth.py", add: 56, del: 18 },
        { name: "runtime_api.py", path: "services/api/src/daftar_api/runtime_api.py", add: 24, del: 6 },
        { name: "models.py", path: "services/api/src/daftar_api/models.py", add: 10, del: 2 },
      ],
    },
    {
      folder: "tests",
      files: [
        { name: "test_auth.py", path: "tests/test_auth.py", add: 72, del: 0 },
        { name: "pyproject.toml", path: "pyproject.toml", add: 4, del: 1 },
        { name: "requirements.txt", path: "requirements.txt", add: 1, del: 0 },
      ],
    },
  ];

  return (
    <div className="flex h-screen w-full bg-[#111310] text-[#EDEBE6] font-sans overflow-hidden select-none">
      {/* Global Dark Navigation Rail */}
      <PrototypeSidebar activeItem="build" />

      {/* Main Workbench Surface */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[#111310]">
        {/* Top Ivory Header Banner matching Reference 02 */}
        <header className="bg-[#F5F1E8] text-[#111310] border-b border-[#DDD9CF] px-6 py-4 shrink-0">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <div className="text-[11px] font-mono tracking-wider uppercase text-[#8C887E]">
                THE WORKBENCH
              </div>
              <h1 className="font-serif text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-[#111310] flex items-center">
                <span>Build / 002</span>
              </h1>
            </div>

            <div className="hidden lg:flex items-center gap-6">
              <div className="text-right">
                <div className="text-[10px] font-mono tracking-widest uppercase text-[#8C887E]">
                  IDEAS
                </div>
                <div className="text-[10px] font-mono tracking-widest uppercase text-[#8C887E]">
                  CODE
                </div>
                <div className="text-[10px] font-mono tracking-widest uppercase text-[#8C887E]">
                  TESTS
                </div>
                <div className="text-[10px] font-mono tracking-widest uppercase text-[#8C887E]">
                  REAL PROGRESS.
                </div>
              </div>

              <div className="text-left font-mono text-[11px] text-[#6E6B63] border-l border-[#DDD9CF] pl-4">
                <div>"THINK</div>
                <div>BUILD</div>
                <div>SHIP</div>
                <div>REPEAT" —</div>
              </div>

              {/* Pixel Skyline Banner */}
              <div className="w-36 sm:w-44 h-14 rounded-lg overflow-hidden border border-[#DDD9CF] bg-white shrink-0">
                <img
                  src="/assets/cozy_pixel_office.png"
                  alt="Studio skyline"
                  className="w-full h-full object-cover pixelated"
                />
              </div>

              <div className="text-right hidden xl:block">
                <div className="text-[9px] font-mono uppercase tracking-widest text-[#8C887E]">
                  A BRIGHTER
                </div>
                <div className="text-[9px] font-mono uppercase tracking-widest text-[#8C887E]">
                  MORE PRODUCTIVE
                </div>
                <div className="text-[9px] font-mono uppercase tracking-widest text-[#8C887E]">
                  YOU.
                </div>
              </div>
            </div>
          </div>

          {/* Secondary Control Strip */}
          <div className="mt-4 pt-3 border-t border-[#DDD9CF] flex flex-wrap items-center justify-between gap-3 text-xs">
            {/* Left Badges */}
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Repository Pill */}
              <div className="px-3 py-1 rounded-lg bg-white border border-[#DDD9CF] flex items-center gap-1.5 font-sans font-medium shadow-xs">
                <span className="font-mono text-[11px] text-[#8C887E]">github</span>
                <span className="font-bold">daftar</span>
                <span className="text-[#8C887E]">/</span>
                <GitBranch className="w-3.5 h-3.5 text-[#6E6B63]" />
                <span className="font-mono text-[11px] text-[#111310]">feat/auth-flow</span>
                <ChevronDown className="w-3 h-3 text-[#8C887E]" />
              </div>

              {/* Isolated Worktree Pill */}
              <div className="px-3 py-1 rounded-lg bg-white border border-[#DDD9CF] flex items-center gap-2 font-mono text-[11px] text-[#6E6B63] shadow-xs">
                <span className="font-bold text-[#111310]">Isolated worktree</span>
                <span className="truncate max-w-[200px] text-[#8C887E]">
                  ~/Projects/daftar/.worktrees/codex-002
                </span>
                <button
                  type="button"
                  onClick={handleCopyCommand}
                  className="hover:text-[#111310] transition-colors"
                  title="Copy worktree path"
                >
                  <Copy className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Right Status Controls */}
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <div className="px-2.5 py-1 rounded-lg bg-[#111310] text-white flex items-center gap-1.5 font-mono text-[11px] font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#D2F832] animate-pulse" />
                  <span>RUNNING</span>
                </div>
                <div className="font-mono text-[11px] text-[#6E6B63]">
                  <span>Session started 10:39 AM</span>
                  <span className="mx-1.5 text-[#DDD9CF]">|</span>
                  <span>Elapsed 4m 12s</span>
                </div>
              </div>

              <button
                type="button"
                className="w-7 h-7 rounded-lg bg-white border border-[#DDD9CF] hover:bg-[#EAE5D9] flex items-center justify-center text-[#111310] transition-colors shadow-xs"
                title="Stop session"
              >
                <Square className="w-3 h-3 fill-current" />
              </button>

              <div className="px-2.5 py-1 rounded-lg bg-white border border-[#DDD9CF] font-mono text-[11px] text-[#111310] font-semibold">
                Session #002
              </div>
            </div>
          </div>
        </header>

        {/* Dark Technical Workbench (3-Column Layout) */}
        <div className="flex-1 flex overflow-hidden p-3.5 lg:p-4 gap-3 lg:gap-4 min-w-0">
          {/* Left Column: Execution Timeline */}
          <div className="w-[210px] xl:w-[260px] bg-[#161814] border border-[#282B24] rounded-2xl flex flex-col shrink-0 overflow-hidden shadow-sm">
            {/* Column Header */}
            <div className="p-3.5 border-b border-[#282B24] flex items-center justify-between">
              <span className="text-xs font-bold text-white tracking-tight">Execution Timeline</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono text-[#8C887E] bg-[#20231D]">
                SEQ
              </span>
            </div>

            {/* Timeline Events Scroll Area */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
              <div className="relative pl-4 space-y-4 before:absolute before:left-1 before:top-2 before:bottom-2 before:w-[2px] before:bg-[#282B24]">
                {timelineEvents.map((evt, idx) => (
                  <div key={idx} className="relative group">
                    {/* Node Dot */}
                    <div
                      className={`absolute -left-[17px] top-1 w-2.5 h-2.5 rounded-full border-2 ${
                        evt.status === "awaiting"
                          ? "bg-[#D2F832] border-[#D2F832] ring-4 ring-[#D2F832]/20 animate-pulse"
                          : "bg-[#282B24] border-[#161814]"
                      }`}
                    />

                    <div
                      className={`p-2.5 rounded-xl border transition-all ${
                        evt.status === "awaiting"
                          ? "bg-[#1C1F1A] border-[#D2F832]/50 shadow-sm"
                          : "bg-[#181A16] border-[#252820] hover:border-[#35392E]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="font-mono text-[10px] text-[#8C887E]">{evt.time}</span>
                        {evt.status === "awaiting" ? (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-mono font-bold bg-[#D2F832] text-[#111310]">
                            ACTIVE
                          </span>
                        ) : (
                          <span className="text-[10px] text-[#6E6B63] hover:text-[#D2F832] flex items-center gap-0.5 cursor-pointer">
                            <span>View</span>
                            <ArrowRight className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>

                      <div className="text-xs font-bold text-[#EDEBE6] mb-0.5 flex items-center gap-1.5">
                        {evt.hasAvatar && (
                          <img
                            src="/assets/avatars/user_avatar.png"
                            alt=""
                            className="w-3.5 h-3.5 rounded pixelated"
                          />
                        )}
                        <span>{evt.title}</span>
                      </div>

                      <div className="text-[11px] text-[#8C887E] leading-snug mb-2">
                        {evt.desc}
                      </div>

                      {evt.badge && (
                        <div className="inline-block px-2 py-0.5 rounded font-mono text-[10px] bg-[#22251E] text-[#D2F832] border border-[#2F332A]">
                          {evt.badge}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {/* Upcoming Steps */}
                <div className="relative pl-1 pt-1 space-y-2 text-[11px] font-mono text-[#6E6B63]">
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full border border-[#6E6B63]" />
                    <span>Running tests</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full border border-[#6E6B63]" />
                    <span>Finalize session</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Center Column: Dense Code & Diff Inspection Pane */}
          <div className="flex-1 bg-[#161814] border border-[#282B24] rounded-2xl flex flex-col min-w-0 overflow-hidden shadow-sm">
            {/* Tabs Header */}
            <div className="px-4 py-2 border-b border-[#282B24] flex items-center justify-between bg-[#131511]">
              <div className="flex items-center gap-1 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab("files")}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
                    activeTab === "files"
                      ? "bg-[#252820] text-white font-bold"
                      : "text-[#8C887E] hover:text-white"
                  }`}
                >
                  <FileCode className="w-3.5 h-3.5 text-[#D2F832]" />
                  <span>Changed Files</span>
                  <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-[#111310] text-[#D2F832]">
                    6
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("tests")}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
                    activeTab === "tests"
                      ? "bg-[#252820] text-white font-bold"
                      : "text-[#8C887E] hover:text-white"
                  }`}
                >
                  <span>tests</span>
                  <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-[#111310] text-[#8C887E]">
                    2
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("commands")}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
                    activeTab === "commands"
                      ? "bg-[#252820] text-white font-bold"
                      : "text-[#8C887E] hover:text-white"
                  }`}
                >
                  <span>Commands</span>
                  <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-[#111310] text-[#8C887E]">
                    4
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("details")}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                    activeTab === "details"
                      ? "bg-[#252820] text-white font-bold"
                      : "text-[#8C887E] hover:text-white"
                  }`}
                >
                  Session Details
                </button>
              </div>

              <button
                type="button"
                className="text-[#6E6B63] hover:text-white transition-colors p-1"
                title="Fullscreen"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Center Content: File Tree on Left, Unified Diff on Right */}
            <div className="flex-1 flex min-h-0 overflow-hidden">
              {/* File Tree Sub-Rail (Visible on wide screens, diff takes full width on compact) */}
              <div className="hidden xl:block w-44 xl:w-52 bg-[#131511] border-r border-[#282B24] p-3 overflow-y-auto space-y-3 shrink-0">
                <div className="text-[10px] font-mono text-[#8C887E] uppercase tracking-wider px-1">
                  6 changed files
                </div>

                {changedFiles.map((grp) => (
                  <div key={grp.folder} className="space-y-1">
                    <div className="text-[11px] font-mono text-[#6E6B63] truncate px-1">
                      📁 {grp.folder}
                    </div>
                    <div className="pl-2 space-y-0.5">
                      {grp.files.map((f) => {
                        const isSel = selectedFile === f.name;
                        return (
                          <button
                            key={f.name}
                            type="button"
                            onClick={() => setSelectedFile(f.name)}
                            className={`w-full text-left px-2 py-1.5 rounded-lg text-xs font-mono flex items-center justify-between transition-colors ${
                              isSel
                                ? "bg-[#282C22] text-[#D2F832] font-bold"
                                : "text-[#EDEBE6]/80 hover:bg-[#1D201A] hover:text-white"
                            }`}
                          >
                            <span className="truncate">{f.name}</span>
                            <span className="text-[10px] shrink-0 font-normal">
                              {f.add > 0 && <span className="text-emerald-400">+{f.add}</span>}{" "}
                              {f.del > 0 && <span className="text-rose-400">-{f.del}</span>}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Code Unified Diff Viewer Pane */}
              <div className="flex-1 flex flex-col min-w-0 bg-[#0E100D] overflow-hidden">
                {/* File Header Bar */}
                <div className="px-4 py-2 border-b border-[#282B24] bg-[#141612] flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileCode className="w-3.5 h-3.5 text-[#D2F832] shrink-0" />
                    <span className="text-xs font-mono text-[#EDEBE6] font-bold truncate">
                      services/api/src/daftar_api/auth.py
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 font-mono text-[10px]">
                    <span className="text-emerald-400">+56</span>
                    <span className="text-rose-400">-18</span>
                  </div>
                </div>

                {/* Diff Lines Table */}
                <div className="flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed text-[#EDEBE6]">
                  <div className="text-[#8C887E] bg-[#1B1E17] px-2 py-0.5 rounded text-[11px] mb-2 inline-block">
                    @@ -18,6 +18,14 @@
                  </div>

                  <div className="table w-full">
                    {/* Unchanged context */}
                    <div className="table-row opacity-60">
                      <span className="table-cell pr-3 select-none text-[#5A5C54] text-right w-8">15</span>
                      <span className="table-cell text-purple-300">from typing import Optional, Dict, Any</span>
                    </div>
                    <div className="table-row opacity-60">
                      <span className="table-cell pr-3 select-none text-[#5A5C54] text-right w-8">16</span>
                      <span className="table-cell text-purple-300">import httpx</span>
                    </div>
                    <div className="table-row opacity-60">
                      <span className="table-cell pr-3 select-none text-[#5A5C54] text-right w-8">17</span>
                      <span className="table-cell text-purple-300">from fastapi import HTTPException, status</span>
                    </div>

                    {/* Additions */}
                    <div className="table-row bg-emerald-950/40 text-emerald-300">
                      <span className="table-cell pr-3 select-none text-emerald-500 text-right w-8">18</span>
                      <span className="table-cell">+ from urllib.parse import urlencode, parse_qs</span>
                    </div>
                    <div className="table-row bg-emerald-950/40 text-emerald-300">
                      <span className="table-cell pr-3 select-none text-emerald-500 text-right w-8">19</span>
                      <span className="table-cell">+ import secrets</span>
                    </div>
                    <div className="table-row bg-emerald-950/40 text-emerald-300">
                      <span className="table-cell pr-3 select-none text-emerald-500 text-right w-8">20</span>
                      <span className="table-cell">+ from datetime import datetime, timedelta</span>
                    </div>
                    <div className="table-row bg-emerald-950/40 text-emerald-300">
                      <span className="table-cell pr-3 select-none text-emerald-500 text-right w-8">21</span>
                      <span className="table-cell">+ from .security import encrypt_token, decrypt_token</span>
                    </div>
                    <div className="table-row bg-emerald-950/40 text-emerald-300">
                      <span className="table-cell pr-3 select-none text-emerald-500 text-right w-8">22</span>
                      <span className="table-cell">+ </span>
                    </div>
                    <div className="table-row bg-emerald-950/40 text-emerald-300">
                      <span className="table-cell pr-3 select-none text-emerald-500 text-right w-8">23</span>
                      <span className="table-cell">+ OAUTH_SCOPES = [</span>
                    </div>
                    <div className="table-row bg-emerald-950/40 text-emerald-300">
                      <span className="table-cell pr-3 select-none text-emerald-500 text-right w-8">24</span>
                      <span className="table-cell pl-4">+ "openid",</span>
                    </div>
                    <div className="table-row bg-emerald-950/40 text-emerald-300">
                      <span className="table-cell pr-3 select-none text-emerald-500 text-right w-8">25</span>
                      <span className="table-cell pl-4">+ "profile",</span>
                    </div>
                    <div className="table-row bg-emerald-950/40 text-emerald-300">
                      <span className="table-cell pr-3 select-none text-emerald-500 text-right w-8">26</span>
                      <span className="table-cell pl-4">+ "email",</span>
                    </div>
                    <div className="table-row bg-emerald-950/40 text-emerald-300">
                      <span className="table-cell pr-3 select-none text-emerald-500 text-right w-8">27</span>
                      <span className="table-cell">+ ]</span>
                    </div>

                    {/* Class implementation */}
                    <div className="table-row opacity-60">
                      <span className="table-cell pr-3 select-none text-[#5A5C54] text-right w-8">28</span>
                      <span className="table-cell text-blue-300">class OpenAIProvider:</span>
                    </div>
                    <div className="table-row opacity-60">
                      <span className="table-cell pr-3 select-none text-[#5A5C54] text-right w-8">29</span>
                      <span className="table-cell pl-4">def __init__(self, client_id: str, client_secret: str):</span>
                    </div>

                    {/* Deletions */}
                    <div className="table-row bg-rose-950/40 text-rose-300">
                      <span className="table-cell pr-3 select-none text-rose-500 text-right w-8">30</span>
                      <span className="table-cell pl-8">- self.auth_url = "https://auth.openai.com/oauth/authorize"</span>
                    </div>
                    <div className="table-row bg-rose-950/40 text-rose-300">
                      <span className="table-cell pr-3 select-none text-rose-500 text-right w-8">31</span>
                      <span className="table-cell pl-8">- self.token_url = "https://auth.openai.com/oauth/token"</span>
                    </div>

                    {/* Replacements */}
                    <div className="table-row bg-emerald-950/40 text-emerald-300">
                      <span className="table-cell pr-3 select-none text-emerald-500 text-right w-8">32</span>
                      <span className="table-cell pl-8">+ self.auth_url = f"&#123;settings.auth_url&#125;/oauth/authorize"</span>
                    </div>
                    <div className="table-row bg-emerald-950/40 text-emerald-300">
                      <span className="table-cell pr-3 select-none text-emerald-500 text-right w-8">33</span>
                      <span className="table-cell pl-8">+ self.token_url = f"&#123;settings.auth_url&#125;/oauth/token"</span>
                    </div>
                    <div className="table-row bg-emerald-950/40 text-emerald-300">
                      <span className="table-cell pr-3 select-none text-emerald-500 text-right w-8">34</span>
                      <span className="table-cell pl-8">+ self.code_challenge_method = "S256"</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Operator Approval & Tests Summary */}
          <div className="w-[260px] xl:w-[320px] flex flex-col gap-3 lg:gap-4 shrink-0 overflow-hidden">
            {/* Operator Approval Card (Solid Chartreuse) matching Reference 02 */}
            <div className="bg-[#D2F832] text-[#111310] p-4 rounded-2xl shadow-lg border border-[#BDE026] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-[10px] font-mono font-bold tracking-wider uppercase mb-1">
                  <span>OPERATOR APPROVAL</span>
                  <span>1 of 1</span>
                </div>

                <h3 className="font-serif text-2xl font-bold tracking-tight leading-tight mb-1.5">
                  Needs your decision
                </h3>

                <p className="text-xs text-[#111310]/80 leading-relaxed mb-3">
                  Codex wants to run a command in the workspace. Review the details carefully before approving.
                </p>

                {/* Command Box */}
                <div className="bg-[#111310] text-white p-3 rounded-xl mb-3 space-y-1.5 font-mono shadow-inner">
                  <div className="text-[10px] text-[#8C887E] flex items-center justify-between">
                    <span>Command</span>
                    <button
                      type="button"
                      onClick={handleCopyCommand}
                      className="text-[#D2F832] hover:underline flex items-center gap-1"
                    >
                      {copiedCmd ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedCmd ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <div className="text-xs font-bold text-[#D2F832] select-all">
                    uv run pytest
                  </div>
                </div>

                <div className="space-y-1 text-xs mb-4">
                  <div className="text-[11px]">
                    <span className="font-bold text-[#111310]">Working directory: </span>
                    <span className="font-mono text-[11px] text-[#111310]/80">/workspace</span>
                  </div>
                  <div className="text-[11px] leading-snug">
                    <span className="font-bold text-[#111310]">Reason: </span>
                    <span className="text-[#111310]/80">
                      Run the authentication test suite to verify the PKCE implementation and ensure no regressions.
                    </span>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setApprovalDecision("approved")}
                  className="w-full py-2.5 rounded-xl bg-[#111310] hover:bg-black text-[#D2F832] font-bold text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-all"
                >
                  <span>{approvalDecision === "approved" ? "Approved ✓" : "Approve"}</span>
                  <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
                </button>

                <button
                  type="button"
                  onClick={() => setApprovalDecision("denied")}
                  className="w-full py-1 text-xs font-semibold text-[#111310]/70 hover:text-[#111310] transition-colors text-center"
                >
                  {approvalDecision === "denied" ? "Denied ✕" : "Deny"}
                </button>
              </div>
            </div>

            {/* Bottom Card: Tests & Checks */}
            <div className="flex-1 bg-[#161814] border border-[#282B24] rounded-2xl p-4 flex flex-col justify-between shadow-sm">
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">Tests & Checks</span>
                  <span className="font-mono text-[10px] text-[#8C887E]">running...</span>
                </div>

                <div className="text-xs text-[#8C887E]">
                  Running test suite with coverage...
                </div>

                {/* Scoreboard */}
                <div className="flex items-center justify-between py-2 px-3 rounded-xl bg-[#121410] border border-[#23261F] font-mono text-xs">
                  <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>12 passed</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-rose-400">
                    <XCircle className="w-3.5 h-3.5" />
                    <span>0 failed</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[#8C887E]">
                    <Clock className="w-3.5 h-3.5" />
                    <span>28.4s</span>
                  </div>
                </div>

                {/* Test Table List */}
                <div className="space-y-1.5 pt-1 font-mono text-[11px]">
                  <div className="flex items-center justify-between text-[#EDEBE6] py-1 border-b border-[#23261F]">
                    <span className="truncate">test_auth.py</span>
                    <span className="text-emerald-400 font-bold shrink-0">8 passed · 12.1s</span>
                  </div>
                  <div className="flex items-center justify-between text-[#EDEBE6] py-1 border-b border-[#23261F]">
                    <span className="truncate">test_security.py</span>
                    <span className="text-emerald-400 font-bold shrink-0">3 passed · 8.7s</span>
                  </div>
                  <div className="flex items-center justify-between text-[#EDEBE6] py-1">
                    <span className="truncate">test_oauth_flow.py</span>
                    <span className="text-emerald-400 font-bold shrink-0">1 passed · 7.6s</span>
                  </div>
                </div>
              </div>

              <div className="text-[10px] font-mono text-[#6E6B63] pt-2 border-t border-[#23261F]">
                Coverage: 94.2% · Strict isolation active
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Status Strip matching Reference 02 */}
        <footer className="bg-[#F5F1E8] text-[#111310] border-t border-[#DDD9CF] px-6 py-1.5 flex items-center justify-between text-[11px] font-mono shrink-0">
          <div className="flex items-center gap-3 truncate">
            <span className="font-bold truncate">Concurrent Test d5c864d6-8fc6-4f61-842f-e3610db55ce0</span>
            <span className="text-[#DDD9CF]">|</span>
            <span>Codex Session #002</span>
            <span className="text-[#DDD9CF]">|</span>
            <span className="truncate">Workspace: .worktrees/codex-002</span>
            <span className="text-[#DDD9CF]">|</span>
            <span className="text-emerald-700 font-bold">Mode: Isolated write</span>
          </div>

          <div className="hidden md:flex items-center gap-3 text-[#6E6B63]">
            <span>Python 3.12</span>
            <span>12:45 PM</span>
            <span>42% CPU</span>
            <span>1.2 GB RAM</span>
          </div>
        </footer>
      </div>
    </div>
  );
};
