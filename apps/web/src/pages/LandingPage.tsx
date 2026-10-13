import React from "react";
import { Link } from "react-router-dom";
import { ExternalLink, ShieldCheck } from "lucide-react";

export const LandingPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-brand-paper text-brand-ink font-sans selection:bg-brand-accent selection:text-brand-ink">
      {/* Top Editorial Header */}
      <header className="h-20 border-b-2 border-brand-ink px-6 md:px-12 flex items-center justify-between max-w-7xl mx-auto">
        <div className="flex items-center gap-3">
          <span className="font-display text-3xl font-black tracking-tight text-brand-ink">
            daftar<span className="text-brand-accent">.</span>
          </span>
          <span className="text-[11px] font-mono font-bold px-2 py-0.5 border-2 border-brand-ink bg-brand-terracotta text-white shadow-neo-sm">
            दफ़्तर
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-8 text-xs font-mono font-bold uppercase tracking-wider text-brand-ink">
          <a href="#how-it-works" className="hover:text-brand-terracotta transition-colors">
            Product
          </a>
          <a href="#milestone-status" className="hover:text-brand-terracotta transition-colors">
            Architecture
          </a>
          <a href="#team" className="hover:text-brand-terracotta transition-colors">
            Team
          </a>
          <a
            href="https://github.com/rupeshhh007/daftar"
            target="_blank"
            rel="noreferrer"
            className="hover:text-brand-terracotta transition-colors flex items-center gap-1"
          >
            <span>Docs</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </nav>

        <div className="flex items-center gap-3">
          <Link
            to="/app"
            className="btn-neo bg-brand-accent text-brand-ink text-xs px-5 py-2.5 uppercase tracking-wider"
          >
            <span>Open App →</span>
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <main className="max-w-7xl mx-auto px-6 md:px-12 py-8 md:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Column: Bold Editorial Typography */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 border-2 border-brand-ink bg-white shadow-neo-sm text-xs font-mono font-bold uppercase tracking-wider">
              <span className="w-2 h-2 rounded-full bg-brand-accent animate-pulse" />
              <span>AI AGENTS. REAL WORK.</span>
            </div>

            <div className="space-y-1">
              <h1 className="font-display text-4xl sm:text-5xl md:text-6xl font-black text-brand-ink leading-[0.95] tracking-tight uppercase">
                Good ideas
                <br />
                deserve a
                <br />
                <span className="inline-block bg-brand-accent px-3 py-1 border-2 border-brand-ink shadow-neo mt-1">
                  whole team.
                </span>
              </h1>
            </div>

            <p className="text-base sm:text-lg text-brand-ink font-medium max-w-xl leading-relaxed">
              Give your AI team a mission. Watch them plan, build and review — inside a focused developer command center and a living pixel-art companion office.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/app"
                className="btn-neo bg-brand-ink text-white hover:text-brand-accent text-sm px-7 py-3.5 tracking-wide"
              >
                <span>OPEN WORKSPACE →</span>
              </Link>

              <Link
                to="/app/projects/10000000-0000-4000-8000-000000000001/office"
                className="btn-neo bg-white text-brand-ink hover:bg-brand-paper text-sm px-6 py-3.5 tracking-wide flex items-center gap-2"
              >
                <span>EXPLORE THE OFFICE ↗</span>
              </Link>
            </div>

            {/* Agent Character Showcase */}
            <div className="pt-4 border-t-2 border-brand-ink/20">
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-brand-ink/70 mb-3">
                Your AI Engineering Team (Milestone 1)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 border-2 border-brand-ink bg-white shadow-neo-sm flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded bg-blue-100 border border-brand-ink flex items-center justify-center text-sm font-bold">
                    👔
                  </div>
                  <div>
                    <div className="text-xs font-bold leading-tight">Manager</div>
                    <div className="text-[10px] font-mono text-emerald-600 font-semibold">Active • Planning</div>
                  </div>
                </div>

                <div className="p-3 border-2 border-brand-ink bg-white shadow-neo-sm flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded bg-emerald-100 border border-brand-ink flex items-center justify-center text-sm font-bold">
                    📋
                  </div>
                  <div>
                    <div className="text-xs font-bold leading-tight">Product Mgr</div>
                    <div className="text-[10px] font-mono text-emerald-600 font-semibold">Active • Specs</div>
                  </div>
                </div>

                <div className="p-3 border-2 border-brand-ink bg-white shadow-neo-sm flex items-center gap-2.5 opacity-80">
                  <div className="w-8 h-8 rounded bg-zinc-100 border border-brand-ink flex items-center justify-center text-sm font-bold">
                    💻
                  </div>
                  <div>
                    <div className="text-xs font-bold leading-tight">Engineer</div>
                    <div className="text-[10px] font-mono text-zinc-500 font-semibold">Milestone 2</div>
                  </div>
                </div>

                <div className="p-3 border-2 border-brand-ink bg-white shadow-neo-sm flex items-center gap-2.5 opacity-80">
                  <div className="w-8 h-8 rounded bg-purple-100 border border-brand-ink flex items-center justify-center text-sm font-bold">
                    🔍
                  </div>
                  <div>
                    <div className="text-xs font-bold leading-tight">Reviewer</div>
                    <div className="text-[10px] font-mono text-zinc-500 font-semibold">Milestone 3</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Isometric Office Building Preview Card */}
          <div className="lg:col-span-5 relative">
            {/* Tilted Sticky Note Sticker */}
            <div className="absolute -top-6 -right-2 z-20 transform rotate-6">
              <div className="bg-brand-accent border-2 border-brand-ink p-3 shadow-neo text-center">
                <span className="font-display font-black text-xs uppercase tracking-wider block text-brand-ink">
                  YOUR AI OFFICE
                </span>
                <span className="font-mono text-[10px] font-bold block text-brand-ink">
                  IN MOTION.
                </span>
              </div>
            </div>

            {/* Office Visual Cutaway Container */}
            <div className="border-4 border-brand-ink bg-workspace-bg shadow-neo-lg overflow-hidden relative group">
              {/* Top window chrome */}
              <div className="bg-workspace-surface border-b-2 border-brand-ink px-4 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 border border-black/40" />
                  <span className="w-2.5 h-2.5 rounded-full bg-yellow-500 border border-black/40" />
                  <span className="w-2.5 h-2.5 rounded-full bg-green-500 border border-black/40" />
                  <span className="ml-2 font-mono text-[11px] text-workspace-text font-bold">
                    daftar.live — Companion Office
                  </span>
                </div>
                <span className="text-[10px] font-mono bg-emerald-950 text-emerald-400 border border-emerald-800 px-1.5 py-0.5 rounded">
                  ● LIVE
                </span>
              </div>

              {/* Office Cutaway Render */}
              <div className="p-6 bg-gradient-to-b from-[#12141a] to-[#0a0b0e] space-y-4">
                <div className="relative rounded border-2 border-[#232634] p-4 bg-[#785135]/20 overflow-hidden">
                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="p-3 border border-amber-800/40 bg-[#3b2314]/80 rounded text-amber-200">
                      <div className="text-xl">🏛️</div>
                      <div className="font-bold text-xs mt-1">Planning Studio</div>
                      <div className="text-[10px] text-amber-400/80 font-mono">Walnut Table & Specs</div>
                    </div>
                    <div className="p-3 border border-amber-800/40 bg-[#3b2314]/80 rounded text-amber-200">
                      <div className="text-xl">🛋️</div>
                      <div className="font-bold text-xs mt-1">Approval Lounge</div>
                      <div className="text-[10px] text-amber-400/80 font-mono">Leather Sofa & Cat</div>
                    </div>
                    <div className="p-3 border border-zinc-800/60 bg-[#161822]/90 rounded text-zinc-300">
                      <div className="text-xl">🖥️</div>
                      <div className="font-bold text-xs mt-1">Engineering Pit</div>
                      <div className="text-[10px] text-zinc-500 font-mono">Dual 4K Workstations</div>
                    </div>
                    <div className="p-3 border border-zinc-800/60 bg-[#161822]/90 rounded text-zinc-300">
                      <div className="text-xl">🔍</div>
                      <div className="font-bold text-xs mt-1">Review Corner</div>
                      <div className="text-[10px] text-zinc-500 font-mono">Diff Audit Station</div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <div className="text-[11px] font-mono text-workspace-muted">
                    PixiJS v8 • Real Backend Events • Zero Fake Typing
                  </div>
                  <Link
                    to="/app/projects/10000000-0000-4000-8000-000000000001/office"
                    className="btn-neo bg-brand-accent text-brand-ink text-xs px-3 py-1.5"
                  >
                    Open Office ↗
                  </Link>
                </div>
              </div>
            </div>

            {/* Bottom Barcode / Tech Stamp */}
            <div className="mt-4 flex items-center justify-between text-[11px] font-mono font-bold text-brand-ink/80 px-1">
              <span>REAL AGENTS • REAL PROGRESS</span>
              <span className="font-bold tracking-widest">||||| ||| ||||||| ||</span>
            </div>
          </div>
        </div>

        {/* 4-Pillar Architectural Philosophy */}
        <section id="how-it-works" className="mt-24 pt-12 border-t-4 border-brand-ink">
          <div className="flex flex-col md:flex-row items-baseline justify-between mb-8 gap-4">
            <div>
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-brand-terracotta">
                How It Works
              </span>
              <h2 className="font-display text-3xl sm:text-4xl font-black uppercase text-brand-ink mt-1">
                Engineering Discipline By Design
              </h2>
            </div>
            <p className="text-xs font-mono text-brand-ink/70 max-w-md">
              Every phase is governed by clear schemas, persisted PostgreSQL events, and explicit human sign-off gates.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="p-6 border-3 border-brand-ink bg-white shadow-neo space-y-3">
              <div className="font-display text-4xl font-black text-brand-ink">01</div>
              <h3 className="font-display font-black text-lg uppercase tracking-tight text-brand-ink">
                PLAN
              </h3>
              <p className="text-xs text-brand-ink/80 leading-relaxed font-sans">
                Turn your high-level ideas into structured execution plans, decomposed tasks, and explicit acceptance criteria.
              </p>
            </div>

            <div className="p-6 border-3 border-brand-ink bg-white shadow-neo space-y-3">
              <div className="font-display text-4xl font-black text-brand-ink">02</div>
              <h3 className="font-display font-black text-lg uppercase tracking-tight text-brand-ink">
                BUILD
              </h3>
              <p className="text-xs text-brand-ink/80 leading-relaxed font-sans">
                AI engineers write and test code strictly adhering to your project constraints, existing architecture, and lint rules.
              </p>
            </div>

            <div className="p-6 border-3 border-brand-ink bg-white shadow-neo space-y-3">
              <div className="font-display text-4xl font-black text-brand-ink">03</div>
              <h3 className="font-display font-black text-lg uppercase tracking-tight text-brand-ink">
                REVIEW
              </h3>
              <p className="text-xs text-brand-ink/80 leading-relaxed font-sans">
                Dedicated reviewer agents verify syntax, diff changes, and test runs before any pull request is opened.
              </p>
            </div>

            <div className="p-6 border-3 border-brand-ink bg-brand-accent shadow-neo space-y-3">
              <div className="font-display text-4xl font-black text-brand-ink">04</div>
              <h3 className="font-display font-black text-lg uppercase tracking-tight text-brand-ink">
                STAY IN CONTROL
              </h3>
              <p className="text-xs text-brand-ink leading-relaxed font-medium">
                You approve, request changes, or reject plans before execution starts. Nothing runs without your explicit authorization.
              </p>
            </div>
          </div>
        </section>

        {/* Milestone 1 Truth In Engineering Notice */}
        <section id="milestone-status" className="mt-16">
          <div className="border-3 border-brand-ink bg-white p-8 shadow-neo space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-brand-terracotta" />
              <h3 className="font-display font-black text-base uppercase tracking-tight text-brand-ink">
                Truth In Engineering — Milestone 1 Capability Status
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-brand-ink/80 leading-relaxed">
              <div className="space-y-2">
                <div className="font-bold text-brand-ink uppercase font-mono text-[11px]">
                  ✓ Currently Available in Milestone 1
                </div>
                <ul className="space-y-1.5 list-disc list-inside">
                  <li>Full Project Workspace management (Create, select, configure)</li>
                  <li>Initial Agent Roster inspection (Manager, PM, Engineer, Reviewer)</li>
                  <li>Living 2D Pixel Office with PixiJS v8 camera pan, zoom, and popout window</li>
                  <li>Contract-conformant Sample Preview Mode for exploring plans and approval gates</li>
                </ul>
              </div>
              <div className="space-y-2">
                <div className="font-bold text-brand-ink uppercase font-mono text-[11px]">
                  ⏳ Upcoming in Milestone 1B / 2
                </div>
                <ul className="space-y-1.5 list-disc list-inside">
                  <li>Live Gemini API planning and autonomous reasoning worker</li>
                  <li>Real-time SSE event streaming from background worker</li>
                  <li>Automated code execution and GitHub PR submission</li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Editorial Footer */}
      <footer className="mt-20 border-t-2 border-brand-ink py-10 px-6 md:px-12 max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-mono font-bold text-brand-ink/70">
        <div className="flex items-center gap-2">
          <span className="font-display text-lg font-black text-brand-ink">daftar.</span>
          <span>— Your AI Engineering Office</span>
        </div>
        <div>Milestone 1C • Local-First • MIT Licensed Sprites</div>
      </footer>
    </div>
  );
};
