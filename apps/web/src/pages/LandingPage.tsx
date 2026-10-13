import React from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Terminal,
  Building2,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
} from "lucide-react";

export const LandingPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-graphite-950 text-offwhite font-sans selection:bg-accent-lime/20 selection:text-accent-lime">
      {/* Top Header */}
      <header className="h-16 border-b border-graphite-800/80 px-8 flex items-center justify-between max-w-7xl mx-auto">
        <div className="flex items-center gap-3">
          <span className="font-mono text-xl font-bold tracking-tight text-offwhite">
            daftar<span className="text-accent-lime">.</span>
          </span>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-graphite-850 text-offwhite-subtle border border-graphite-750">
            दफ़्तर
          </span>
        </div>

        <div className="flex items-center gap-4">
          <Link
            to="/app"
            className="px-4 py-2 rounded-lg bg-accent-lime hover:bg-accent-lime-hover text-graphite-950 font-semibold text-xs transition-all shadow-md shadow-accent-lime/10 flex items-center gap-1.5"
          >
            <span>Launch Workspace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <section className="py-20 px-8 max-w-5xl mx-auto text-center space-y-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-graphite-900 border border-graphite-750 text-xs font-mono text-accent-lime">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Milestone 1 — Premium Workspace & Living Pixel Office</span>
        </div>

        <h1 className="text-4xl sm:text-6xl font-bold text-offwhite tracking-tight leading-[1.1] max-w-4xl mx-auto">
          The autonomous AI engineering office with{" "}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-offwhite via-offwhite to-accent-lime">
            physical presence
          </span>
          .
        </h1>

        <p className="text-base sm:text-lg text-offwhite-muted max-w-2xl mx-auto font-sans leading-relaxed">
          Daftar pairs a Linear-caliber developer command center with an authentic top-down pixel-art office. Real domain events, structured planning, and human-in-the-loop approval.
        </p>

        <div className="pt-4 flex flex-wrap items-center justify-center gap-4">
          <Link
            to="/app"
            className="px-6 py-3 rounded-xl bg-accent-lime hover:bg-accent-lime-hover text-graphite-950 font-semibold text-sm transition-all shadow-lg shadow-accent-lime/15 flex items-center gap-2"
          >
            <span>Enter Daftar Workspace</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <Link
            to="/app/projects/10000000-0000-4000-8000-000000000001/office"
            className="px-6 py-3 rounded-xl bg-graphite-900 hover:bg-graphite-850 text-offwhite border border-graphite-750 text-sm font-medium transition-colors flex items-center gap-2"
          >
            <Building2 className="w-4 h-4 text-accent-lime" />
            <span>Open Living Office (Popout)</span>
          </Link>
        </div>
      </section>

      {/* Two First-Class Surfaces Grid */}
      <section className="py-12 px-8 max-w-6xl mx-auto">
        <div className="text-center mb-12">
          <h2 className="text-xs font-mono uppercase tracking-widest text-accent-lime mb-2">
            Design Philosophy
          </h2>
          <h3 className="text-2xl sm:text-3xl font-bold text-offwhite tracking-tight">
            Two Equally First-Class Product Surfaces
          </h3>
          <p className="text-xs text-offwhite-muted mt-2 max-w-xl mx-auto">
            Both surfaces reflect the exact same persisted backend PostgreSQL events with zero fabricated activity.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Surface A: Command Center */}
          <div className="p-8 rounded-2xl bg-graphite-900 border border-graphite-800 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-xl bg-graphite-800 border border-graphite-750 flex items-center justify-center text-accent-lime">
                <Terminal className="w-6 h-6" />
              </div>
              <h4 className="text-xl font-bold text-offwhite">
                Experience A — Developer Command Center
              </h4>
              <p className="text-xs text-offwhite-muted leading-relaxed">
                Restrained, graphite-toned developer workspace inspired by Linear and high-end IDEs. Submit missions, inspect decomposed task specs, review acceptance criteria, and enforce approval gates.
              </p>
            </div>

            <ul className="space-y-2 text-xs font-mono text-offwhite-dim border-t border-graphite-800 pt-4">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-accent-lime" />
                <span>Deterministic domain event stream via SSE</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-accent-lime" />
                <span>Stateful approval decisions with idempotency</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-accent-lime" />
                <span>Immutable plan versions and structured JSON specs</span>
              </li>
            </ul>
          </div>

          {/* Surface B: Living Pixel Office */}
          <div className="p-8 rounded-2xl bg-graphite-900 border border-graphite-800 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-xl bg-graphite-800 border border-graphite-750 flex items-center justify-center text-accent-lime">
                <Building2 className="w-6 h-6" />
              </div>
              <h4 className="text-xl font-bold text-offwhite">
                Experience B — Living 2D Pixel Office
              </h4>
              <p className="text-xs text-offwhite-muted leading-relaxed">
                High-polish, top-down pixel-art office powered by PixiJS v8. Distinct characters for Manager, PM, Engineer, and Reviewer. Dedicated stations, executive conference table, and animated approval podium.
              </p>
            </div>

            <ul className="space-y-2 text-xs font-mono text-offwhite-dim border-t border-graphite-800 pt-4">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-accent-lime" />
                <span>Opens in separate window via popout action</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-accent-lime" />
                <span>Interactive agent inspector and camera pan/zoom</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-accent-lime" />
                <span>Accessible fallback mode & reduced-motion support</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Truth in Engineering Banner */}
      <section className="py-12 px-8 max-w-4xl mx-auto">
        <div className="p-6 rounded-2xl bg-graphite-900/60 border border-graphite-800 text-center space-y-3">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-graphite-800 text-[11px] font-mono text-offwhite-subtle">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
            <span>Truth In Engineering — No Hallucinated Work</span>
          </div>
          <p className="text-xs text-offwhite-muted max-w-xl mx-auto leading-relaxed">
            In Daftar Milestone 1, agents never fake writing code or execute shell commands. The office truthfully represents real backend planning progress. Engineer and Reviewer remain properly labeled as off-duty until Phase 2 and Phase 3.
          </p>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-8 border-t border-graphite-800/80 px-8 text-center text-xs font-mono text-offwhite-subtle">
        <span>Daftar (दफ़्तर) — AI Multi-Agent Platform • Milestone 1C</span>
      </footer>
    </div>
  );
};
