import React, { useState } from "react";
import { PrototypeSidebar } from "./PrototypeSidebar";
import {
  Search,
  Plus,
  ArrowRight,
  MoreHorizontal,
  Edit2,
  Sparkles,
} from "lucide-react";

export const ProjectsIndexPrototype: React.FC = () => {
  const [selectedProjectId, setSelectedProjectId] = useState("01");
  const [searchQuery, setSearchQuery] = useState("");

  const projects = [
    {
      id: "01",
      number: "01",
      name: "Daftar Studio",
      iconBg: "bg-[#111310]",
      iconText: "text-[#D2F832]",
      iconLetter: "D",
      desc: "The core multi-agent AI engineering platform. Workspace with planning, coding and real human control.",
      updated: "15 Oct 2026, 14:28",
      created: "21 Sep 2026",
      status: "Workspace",
      roster: "4 agents",
      path: "/Projects/daftar",
      notes: "Main development workspace for Daftar. Includes runtime, frontend, backend and design system. Used for ongoing development and experimentation.",
    },
    {
      id: "02",
      number: "02",
      name: "Wordle Arena",
      iconBg: "bg-[#1A3835]",
      iconText: "text-emerald-300",
      iconLetter: "W",
      desc: "Multiplayer wordle game with real-time matches, leaderboards and a clean, modern interface.",
      updated: "12 Oct 2026, 19:14",
      created: "01 Oct 2026",
      status: "Workspace",
      roster: "2 agents",
      path: "/Projects/wordle-arena",
      notes: "Production deployment with WebSockets matchmaker and PostgreSQL ranking database.",
    },
    {
      id: "03",
      number: "03",
      name: "CrisisOS",
      iconBg: "bg-[#28221E]",
      iconText: "text-amber-400",
      iconLetter: "▲",
      desc: "Disaster response and resource routing platform for emergency management with real-time mapping.",
      updated: "09 Oct 2026, 11:03",
      created: "28 Sep 2026",
      status: "Workspace",
      roster: "3 agents",
      path: "/Projects/crisis-os",
      notes: "Offline-first incident coordination tool with mobile field sync and map layers.",
    },
    {
      id: "04",
      number: "04",
      name: "JanSetu",
      iconBg: "bg-[#1E2E1B]",
      iconText: "text-lime-300",
      iconLetter: "🌱",
      desc: "Welfare scheme change detection and citizen recommendation platform with admin review system.",
      updated: "05 Oct 2026, 16:21",
      created: "15 Sep 2026",
      status: "Workspace",
      roster: "4 agents",
      path: "/Projects/jansetu",
      notes: "Bilingual portal checking ministry gazettes and extracting citizen eligibility rules.",
    },
  ];

  const selectedProject = projects.find((p) => p.id === selectedProjectId) || projects[0];

  return (
    <div className="flex h-screen w-full bg-[#F5F1E8] text-[#111310] font-sans overflow-hidden select-none">
      {/* Global Dark Navigation Rail */}
      <PrototypeSidebar
        activeItem="projects"
        workspaceName="Concurrent Test"
        isProjectsSubmenuExpanded={true}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[#F5F1E8]">
        {/* Top Header */}
        <header className="px-8 py-5 border-b border-[#DDD9CF] flex items-center justify-between shrink-0">
          <div className="text-[11px] font-mono tracking-wider uppercase text-[#8C887E]">
            PROJECTS / 04
          </div>

          <div className="flex items-center gap-3">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#8C887E] absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search projects... (⌘K)"
                className="pl-8 pr-4 py-1.5 bg-[#EAE5D9]/70 hover:bg-[#EAE5D9] focus:bg-white border border-[#DDD9CF] rounded-lg text-xs text-[#111310] placeholder-[#8C887E] focus:outline-none focus:border-[#111310] transition-colors w-48 sm:w-64"
              />
            </div>

            <button
              type="button"
              className="px-3.5 py-1.5 rounded-lg bg-[#D2F832] hover:bg-[#C2E822] text-[#111310] text-xs font-bold transition-all shadow-sm flex items-center gap-1 active:scale-95"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>New project</span>
            </button>
          </div>
        </header>

        {/* Main 2-Column Split: Table on Left, Editorial Spread on Right */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Table Area */}
          <div className="flex-1 flex flex-col min-w-0 border-r border-[#DDD9CF] overflow-y-auto p-8 space-y-6">
            {/* Hero Section matching Reference 03 */}
            <div className="flex items-start justify-between gap-6 pb-2">
              <div className="space-y-1">
                <h1 className="font-serif text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight text-[#111310]">
                  Your work<span className="text-[#D2F832]">.</span>
                </h1>
                <p className="text-sm text-[#6E6B63]">
                  Ideas, code, and agents — all in one place.
                </p>
              </div>

              {/* Pixel Art Vignette Strip */}
              <div className="hidden md:flex items-center gap-3 px-3 py-2 rounded-xl bg-[#EAE5D9]/70 border border-[#DDD9CF] shrink-0">
                <div className="w-14 h-12 rounded overflow-hidden shrink-0">
                  <img
                    src="/assets/cozy_pixel_desk.png"
                    alt=""
                    className="w-full h-full object-cover pixelated"
                  />
                </div>
                <div className="text-left font-mono text-[9px] text-[#8C887E] leading-tight">
                  <div>GOOD</div>
                  <div>IDEAS</div>
                  <div>BUILD</div>
                  <div>BETTER DAYS.</div>
                </div>
                <Sparkles className="w-3 h-3 text-[#D2F832] shrink-0" />
              </div>
            </div>

            {/* Projects Table */}
            <div className="space-y-1">
              {/* Table Column Headers */}
              <div className="grid grid-cols-12 px-4 py-2 text-[10px] font-mono uppercase tracking-wider text-[#8C887E] border-b border-[#DDD9CF]">
                <div className="col-span-1">#</div>
                <div className="col-span-5 lg:col-span-5">Project</div>
                <div className="hidden sm:block sm:col-span-3">Updated</div>
                <div className="col-span-4 sm:col-span-2">Status</div>
                <div className="col-span-2 sm:col-span-1 text-right"></div>
              </div>

              {/* Project Rows */}
              <div className="space-y-2 pt-1">
                {projects.map((proj) => {
                  const isSelected = selectedProjectId === proj.id;
                  return (
                    <div
                      key={proj.id}
                      onClick={() => setSelectedProjectId(proj.id)}
                      className={`grid grid-cols-12 items-center px-4 py-3.5 rounded-2xl border transition-all cursor-pointer group ${
                        isSelected
                          ? "bg-[#E8F89A] border-[#D0E858] shadow-sm"
                          : "bg-white/40 hover:bg-white border-[#DDD9CF] hover:shadow-xs"
                      }`}
                    >
                      {/* Number Column */}
                      <div className="col-span-1 font-serif text-lg sm:text-2xl font-bold text-[#111310]">
                        {proj.number}
                      </div>

                      {/* Project Icon & Title & Description */}
                      <div className="col-span-5 lg:col-span-5 flex items-start gap-2.5 sm:gap-3.5 pr-2">
                        <div
                          className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl ${proj.iconBg} ${proj.iconText} flex items-center justify-center font-bold text-xs sm:text-sm shrink-0 shadow-sm mt-0.5`}
                        >
                          {proj.iconLetter}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-serif text-sm sm:text-base lg:text-lg font-bold text-[#111310] leading-snug group-hover:text-black truncate">
                            {proj.name}
                          </h3>
                          <p className="text-[11px] sm:text-xs text-[#6E6B63] leading-relaxed line-clamp-1 sm:line-clamp-2 mt-0.5">
                            {proj.desc}
                          </p>
                        </div>
                      </div>

                      {/* Updated Date */}
                      <div className="hidden sm:block sm:col-span-3 text-xs font-mono text-[#6E6B63] truncate">
                        {proj.updated}
                      </div>

                      {/* Status Pill */}
                      <div className="col-span-4 sm:col-span-2 text-xs font-medium text-[#111310] truncate">
                        {proj.status}
                      </div>

                      {/* Action Arrow Circle */}
                      <div className="col-span-2 sm:col-span-1 text-right">
                        <div
                          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center ml-auto transition-transform group-hover:scale-105 ${
                            isSelected
                              ? "bg-[#111310] text-[#D2F832]"
                              : "bg-[#111310] text-white hover:bg-black"
                          }`}
                        >
                          <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Inline Add Project Row */}
                <button
                  type="button"
                  className="w-full py-3 rounded-2xl border border-dashed border-[#DDD9CF] hover:border-[#111310] hover:bg-white/50 text-[#8C887E] hover:text-[#111310] flex items-center justify-center gap-2 text-xs font-medium transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create new workspace</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Detail Spread Area matching Reference 03 */}
          <div className="w-[300px] lg:w-[350px] xl:w-[410px] bg-[#F5F1E8] p-5 lg:p-7 overflow-y-auto flex flex-col justify-between shrink-0 space-y-5">
            <div className="space-y-6">
              {/* Framed Studio Room Pixel Art Card */}
              <div className="rounded-2xl overflow-hidden border border-[#DDD9CF] aspect-[4/3] bg-[#0E1017] shadow-sm relative group">
                <img
                  src="/assets/office_room_pixel_art.png"
                  alt="Daftar Living Office"
                  className="w-full h-full object-cover pixelated"
                />
                <div className="absolute top-3 right-3 px-2 py-0.5 rounded bg-black/60 backdrop-blur-xs text-[9px] font-mono text-white tracking-widest uppercase">
                  MAKE IT REAL
                </div>
              </div>

              {/* Selected Metadata Title */}
              <div className="space-y-2">
                <div className="text-[11px] font-mono text-[#8C887E] uppercase tracking-wider">
                  SELECTED / {selectedProject.number}
                </div>
                <h2 className="font-serif text-3xl font-bold tracking-tight text-[#111310]">
                  {selectedProject.name}
                </h2>
                <p className="text-xs text-[#6E6B63] leading-relaxed">
                  {selectedProject.desc}
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#D2F832] hover:bg-[#C2E822] text-[#111310] font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all"
                >
                  <span>Open workspace</span>
                  <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
                </button>
                <button
                  type="button"
                  className="p-2.5 rounded-xl border border-[#DDD9CF] hover:bg-[#EAE5D9] text-[#111310] transition-colors"
                  title="More options"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>

              {/* Specs Breakdown Table */}
              <div className="pt-2 border-t border-[#DDD9CF] space-y-2 font-mono text-xs">
                <div className="flex items-center justify-between py-1 border-b border-[#DDD9CF]/60">
                  <span className="text-[#8C887E]">CREATED</span>
                  <span className="text-[#111310] font-medium">{selectedProject.created}</span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-[#DDD9CF]/60">
                  <span className="text-[#8C887E]">UPDATED</span>
                  <span className="text-[#111310] font-medium">{selectedProject.updated}</span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-[#DDD9CF]/60">
                  <span className="text-[#8C887E]">ROSTER</span>
                  <span className="text-[#111310] font-medium">{selectedProject.roster}</span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-[#DDD9CF]/60">
                  <span className="text-[#8C887E]">TYPE</span>
                  <span className="text-[#111310] font-medium">{selectedProject.status}</span>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-[#8C887E]">PATH</span>
                  <span className="text-[#111310] font-medium truncate max-w-[200px]">{selectedProject.path}</span>
                </div>
              </div>

              {/* Notes Box */}
              <div className="rounded-xl bg-[#EAE5D9]/70 border border-[#DDD9CF] p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#8C887E]">
                    NOTES
                  </span>
                  <button type="button" className="text-[11px] text-[#6E6B63] hover:text-[#111310] flex items-center gap-1">
                    <Edit2 className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                </div>
                <p className="text-xs text-[#111310]/80 leading-relaxed font-sans">
                  {selectedProject.notes}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
