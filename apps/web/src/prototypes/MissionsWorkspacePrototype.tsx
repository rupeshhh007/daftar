import React, { useState } from "react";
import { PrototypeSidebar } from "./PrototypeSidebar";
import {
  Search,
  Plus,
  ArrowRight,
  ChevronDown,
  CheckCircle2,
  Clock,
  Edit,
  Trash2,
  FileText,
  MoreHorizontal,
} from "lucide-react";

export const MissionsWorkspacePrototype: React.FC = () => {
  const [activeTab, setActiveTab] = useState<"overview" | "missions" | "people" | "activity">("missions");

  const agents = [
    {
      name: "Manager",
      role: "Coordinates tasks and keeps track of progress.",
      status: "Idle",
      avatar: "/assets/avatars/manager.png",
      isActive: true,
    },
    {
      name: "Product Manager",
      role: "Understands requirements and breaks them into actionable plans.",
      status: "Idle",
      avatar: "/assets/avatars/product_manager.png",
      isActive: true,
    },
    {
      name: "Engineer",
      role: "Implements the plan using Codex with tool approvals.",
      status: "Not activated",
      avatar: "/assets/avatars/engineer.png",
      isActive: false,
    },
    {
      name: "Reviewer",
      role: "Reviews code changes, suggests improvements and ensures quality.",
      status: "Not activated",
      avatar: "/assets/avatars/reviewer.png",
      isActive: false,
    },
  ];

  return (
    <div className="flex h-screen w-full bg-[#F5F1E8] text-[#111310] font-sans overflow-hidden select-none">
      {/* Global Dark Navigation Rail */}
      <PrototypeSidebar
        activeItem="missions"
        workspaceName="Concurrent Test"
        isProjectsSubmenuExpanded={true}
      />

      {/* Main Workspace Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[#F5F1E8]">
        {/* Top Header */}
        <header className="px-8 py-4 border-b border-[#DDD9CF] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-xs font-mono text-[#8C887E]">
            <span>Projects</span>
            <span>/</span>
            <span className="text-[#111310] font-semibold">Concurrent Test</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#8C887E] absolute left-3 pointer-events-none" />
              <input
                type="text"
                placeholder="Search projects, missions... (⌘K)"
                className="pl-8 pr-4 py-1.5 bg-[#EAE5D9]/70 hover:bg-[#EAE5D9] focus:bg-white border border-[#DDD9CF] rounded-lg text-xs text-[#111310] placeholder-[#8C887E] focus:outline-none focus:border-[#111310] transition-colors w-48 sm:w-64"
              />
            </div>

            <button
              type="button"
              className="px-3 py-1.5 rounded-lg bg-white border border-[#DDD9CF] text-xs font-mono text-[#111310] flex items-center gap-2 hover:bg-[#EAE5D9] transition-colors shadow-xs"
            >
              <span>Concurrent Test (Personal workspace)</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#8C887E]" />
            </button>
          </div>
        </header>

        {/* Title & Navigation Tabs Bar */}
        <div className="px-8 pt-6 pb-2 border-b border-[#DDD9CF] shrink-0 space-y-4">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <h1 className="font-serif text-4xl sm:text-5xl font-bold tracking-tight text-[#111310] flex items-center">
                <span>Daftar Studio</span>
                <span className="w-2.5 h-2.5 rounded-full bg-[#D2F832] inline-block ml-1" />
              </h1>
              <p className="text-sm text-[#6E6B63]">
                From a thought to working software.
              </p>
            </div>

            <button
              type="button"
              className="px-4 py-2 rounded-xl bg-[#D2F832] hover:bg-[#C2E822] text-[#111310] font-bold text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition-all"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>New mission</span>
              <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </div>

          {/* Sub Navigation Tabs matching Reference 04 */}
          <div className="flex items-center gap-8 text-sm">
            <button
              type="button"
              onClick={() => setActiveTab("overview")}
              className={`pb-3 font-medium transition-colors ${
                activeTab === "overview"
                  ? "text-[#111310] border-b-2 border-[#111310] font-bold"
                  : "text-[#8C887E] hover:text-[#111310]"
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("missions")}
              className={`pb-3 font-medium transition-colors relative ${
                activeTab === "missions"
                  ? "text-[#111310] font-bold border-b-2 border-[#D2F832]"
                  : "text-[#8C887E] hover:text-[#111310]"
              }`}
            >
              <span>Missions</span>
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D2F832]" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("people")}
              className={`pb-3 font-medium transition-colors ${
                activeTab === "people"
                  ? "text-[#111310] border-b-2 border-[#111310] font-bold"
                  : "text-[#8C887E] hover:text-[#111310]"
              }`}
            >
              People
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("activity")}
              className={`pb-3 font-medium transition-colors ${
                activeTab === "activity"
                  ? "text-[#111310] border-b-2 border-[#111310] font-bold"
                  : "text-[#8C887E] hover:text-[#111310]"
              }`}
            >
              Activity
            </button>
          </div>
        </div>

        {/* Main Content Area (2 Columns) */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 lg:p-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-start">
            {/* Left Column: Active Mission Details & Steps (7 cols) */}
            <div className="lg:col-span-7 space-y-6">
              {/* Mission Header Card */}
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <span className="font-serif text-2xl font-bold text-[#111310]">
                    01 / Active mission
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-medium flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                    <span>In Progress</span>
                  </span>
                </div>

                <h2 className="font-sans text-xl font-bold text-[#111310] leading-snug">
                  Build a full-stack task manager with authentication, real-time updates and clean UI.
                </h2>

                {/* Tech Tags */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {["Web App", "Spring Boot", "React", "PostgreSQL"].map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#DDD9CF] text-xs font-mono text-[#6E6B63] shadow-xs"
                    >
                      {tag}
                    </span>
                  ))}
                </div>

                {/* Meta details */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs font-mono text-[#6E6B63] border-t border-[#DDD9CF]/80">
                  <div>
                    <div className="text-[10px] uppercase text-[#8C887E]">Created</div>
                    <div className="text-[#111310] font-medium mt-0.5">15 Oct 2026, 12:14 PM</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-[#8C887E]">Last updated</div>
                    <div className="text-[#111310] font-medium mt-0.5">15 Oct 2026, 01:32 PM</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-[#8C887E]">Repository</div>
                    <div className="text-[#111310] font-medium mt-0.5 flex items-center gap-1">
                      <span>github rupeshhh007/taskflow</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Stepped Phase Timeline matching Reference 04 */}
              <div className="space-y-3 pt-2">
                {/* Step 1: Define the work (Completed) */}
                <div className="p-4 rounded-2xl bg-white border border-[#DDD9CF] flex items-start justify-between gap-4 shadow-xs">
                  <div className="flex items-start gap-3.5">
                    <div className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-[#111310]">Define the work</div>
                      <div className="text-xs text-[#6E6B63] mt-0.5">
                        You described the requirements and goals for this mission.
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono text-xs text-[#8C887E]">12:14 PM</span>
                  </div>
                </div>

                {/* Step 2: Review the plan (Active / Awaiting approval) */}
                <div className="p-4 rounded-2xl bg-[#E8F89A]/50 border-2 border-[#D2F832] flex items-start justify-between gap-4 shadow-sm">
                  <div className="flex items-start gap-3.5">
                    <div className="w-6 h-6 rounded-full bg-[#D2F832] text-[#111310] border-2 border-[#111310] flex items-center justify-center shrink-0 mt-0.5 shadow-xs animate-pulse">
                      <span className="w-2 h-2 rounded-full bg-[#111310]" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-[#111310] flex items-center gap-2">
                        <span>Review the plan</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-100 text-amber-800 border border-amber-300 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>Awaiting approval</span>
                        </span>
                      </div>
                      <div className="text-xs text-[#111310]/80 mt-1 leading-relaxed">
                        Daftar has analyzed the requirements and prepared an implementation plan. Review the plan and approve to start coding.
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono text-xs text-[#111310] font-bold">01:32 PM</span>
                  </div>
                </div>

                {/* Step 3: Build with approval (Pending) */}
                <div className="p-4 rounded-2xl bg-white/60 border border-[#DDD9CF] flex items-start justify-between gap-4 opacity-75">
                  <div className="flex items-start gap-3.5">
                    <div className="w-6 h-6 rounded-full bg-[#EAE5D9] text-[#8C887E] font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 border border-[#DDD9CF]">
                      3
                    </div>
                    <div>
                      <div className="text-sm font-bold text-[#6E6B63]">Build with approval</div>
                      <div className="text-xs text-[#8C887E] mt-0.5 leading-relaxed">
                        Codex will implement the plan in an isolated worktree with human-in-the-loop approvals for file changes and command execution.
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono text-xs text-[#8C887E]">
                    —
                  </div>
                </div>

                {/* Step 4: Inspect the result (Pending) */}
                <div className="p-4 rounded-2xl bg-white/60 border border-[#DDD9CF] flex items-start justify-between gap-4 opacity-75">
                  <div className="flex items-start gap-3.5">
                    <div className="w-6 h-6 rounded-full bg-[#EAE5D9] text-[#8C887E] font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 border border-[#DDD9CF]">
                      4
                    </div>
                    <div>
                      <div className="text-sm font-bold text-[#6E6B63]">Inspect the result</div>
                      <div className="text-xs text-[#8C887E] mt-0.5 leading-relaxed">
                        Review the changes, test the implementation and merge when ready.
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono text-xs text-[#8C887E]">
                    —
                  </div>
                </div>
              </div>

              {/* Bottom Action Controls */}
              <div className="flex items-center justify-between pt-3 border-t border-[#DDD9CF]">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    className="px-4 py-2 rounded-xl bg-[#111310] hover:bg-black text-white font-bold text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition-all"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#D2F832]" />
                    <span>View plan</span>
                  </button>
                  <button
                    type="button"
                    className="px-4 py-2 rounded-xl bg-white border border-[#DDD9CF] hover:bg-[#EAE5D9] text-[#111310] font-medium text-xs flex items-center gap-1.5 shadow-xs transition-colors"
                  >
                    <Edit className="w-3.5 h-3.5 text-[#6E6B63]" />
                    <span>Edit mission</span>
                  </button>
                  <button
                    type="button"
                    className="p-2 rounded-xl bg-white border border-[#DDD9CF] hover:bg-[#EAE5D9] text-[#111310] transition-colors"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  className="px-3.5 py-2 rounded-xl border border-rose-300 hover:bg-rose-50 text-rose-700 text-xs font-medium flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Cancel mission</span>
                </button>
              </div>
            </div>

            {/* Right Column: Agent Team & Studio Art (5 cols) */}
            <div className="lg:col-span-5 space-y-6">
              {/* Agent Team Roster Card */}
              <div className="rounded-2xl bg-white border border-[#DDD9CF] p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif text-lg font-bold text-[#111310]">Agent Team</h3>
                  <span className="font-mono text-xs text-[#8C887E]">4 agents</span>
                </div>

                <div className="space-y-3.5">
                  {agents.map((ag) => (
                    <div key={ag.name} className="flex items-start gap-3">
                      <img
                        src={ag.avatar}
                        alt={ag.name}
                        className="w-8 h-8 rounded-lg pixelated border border-[#DDD9CF] shrink-0 mt-0.5 shadow-xs"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#111310]">{ag.name}</span>
                          <span
                            className={`text-[10px] font-mono flex items-center gap-1 ${
                              ag.isActive ? "text-[#2BB864]" : "text-[#8C887E]"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                ag.isActive ? "bg-[#2BB864]" : "bg-[#8C887E]/60"
                              }`}
                            />
                            <span>{ag.status}</span>
                          </span>
                        </div>
                        <p className="text-[11px] text-[#6E6B63] leading-snug mt-0.5">
                          {ag.role}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Framed Pixel Art Studio Scene */}
              <div className="rounded-2xl overflow-hidden border border-[#DDD9CF] aspect-[16/9] bg-[#0E1017] shadow-sm relative group">
                <img
                  src="/assets/office_room_pixel_art.png"
                  alt="Daftar Living Office"
                  className="w-full h-full object-cover pixelated"
                />
              </div>

              {/* Editorial Quote Box matching Reference 04 */}
              <div className="rounded-2xl bg-[#EAE5D9]/70 border border-[#DDD9CF] p-4 flex items-center justify-between gap-4">
                <div className="font-serif italic text-sm text-[#111310] leading-snug">
                  <div>// A small team of agents.</div>
                  <div>A big place for ideas.</div>
                </div>
                <div className="text-right font-mono text-[9px] uppercase tracking-widest text-[#8C887E] shrink-0">
                  <div>MAKE IT REAL</div>
                  <div>TOGETHER</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
