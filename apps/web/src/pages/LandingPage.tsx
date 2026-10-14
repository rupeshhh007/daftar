import React from "react";
import { Link } from "react-router-dom";
import { Play, Building2, ShieldCheck, CheckCircle2 } from "lucide-react";
import { IsometricOfficeIllustration } from "../components/IsometricOfficeIllustration";
import plannerAvatar from "../assets/avatars/planner.png";
import engineerAvatar from "../assets/avatars/engineer.png";
import reviewerAvatar from "../assets/avatars/reviewer.png";
import deployerAvatar from "../assets/avatars/deployer.png";

export const LandingPage: React.FC = () => {

  const openOfficePopout = () => {
    const url = "/app/projects/10000000-0000-4000-8000-000000000001/office?preview=true&window=true";
    const popup = window.open(
      url,
      "daftar_office_preview",
      "width=1280,height=820,resizable=yes,scrollbars=no,status=no"
    );
    if (!popup || popup.closed || typeof popup.closed === "undefined") {
      window.open(url, "_blank");
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f2e7] text-[#0e1017] font-sans selection:bg-[#d2f832] selection:text-[#0e1017] overflow-x-hidden w-full">
      {/* Authoritative Reference 01 Header */}
      <header className="h-16 sm:h-20 px-4 sm:px-6 md:px-12 flex items-center justify-between max-w-7xl mx-auto w-full">
        {/* Brand Logo */}
        <Link to="/" className="flex items-center gap-1.5 group shrink-0">
          <span className="font-sans text-xl sm:text-3xl font-black tracking-tight text-[#0e1017]">
            daftar<span className="text-[#0e1017]">.</span>
          </span>
        </Link>

        {/* Center Nav Links */}
        <nav className="hidden md:flex items-center gap-9 text-xs font-mono font-bold uppercase tracking-[0.16em] text-[#0e1017]">
          <a href="#product" className="hover:opacity-70 transition-opacity">
            PRODUCT
          </a>
          <a href="#pricing" className="hover:opacity-70 transition-opacity">
            PRICING
          </a>
          <a
            href="https://github.com/rupeshhh007/daftar"
            target="_blank"
            rel="noreferrer"
            className="hover:opacity-70 transition-opacity"
          >
            DOCS
          </a>
          <a href="#careers" className="hover:opacity-70 transition-opacity">
            CAREERS
          </a>
        </nav>

        {/* Right CTA Actions */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <Link
            to="/app"
            className="hidden sm:inline-flex btn-neo bg-white text-[#0e1017] text-xs px-4 py-2 font-bold uppercase tracking-wider rounded-md"
          >
            LOG IN
          </Link>
          <Link
            to="/app"
            className="btn-neo bg-[#d2f832] text-[#0e1017] text-[11px] sm:text-xs px-2.5 sm:px-5 py-1.5 sm:py-2 font-bold uppercase tracking-wider rounded-md flex items-center gap-1"
          >
            <span className="hidden sm:inline">GET STARTED</span>
            <span className="sm:hidden">START</span>
            <span>→</span>
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-6 pb-12 md:pb-16 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center w-full min-w-0">
          {/* Left Column: Authoritative Editorial Condensed Typography */}
          <div className="lg:col-span-6 space-y-5 sm:space-y-6 min-w-0 w-full">
            <div className="text-xs sm:text-sm font-mono font-bold uppercase tracking-[0.22em] text-[#0e1017]/75">
              AI AGENTS. REAL WORK.
            </div>

            <div className="space-y-2">
              <h1 className="font-condensed text-4xl sm:text-6xl md:text-[84px] lg:text-[90px] font-black text-[#0e1017] leading-[1.04] tracking-normal uppercase">
                GOOD IDEAS
                <br />
                DESERVE A
                <br />
                <span className="inline-block bg-[#d2f832] px-3 sm:px-6 py-1.5 sm:py-2.5 border-[3px] border-[#0e1017] mt-2 sm:mt-4 shadow-[4px_4px_0px_#0e1017] max-w-full">
                  WHOLE TEAM.
                </span>
              </h1>
            </div>

            <p className="text-sm sm:text-base md:text-lg text-[#0e1017]/85 font-medium max-w-xl leading-relaxed pt-1 sm:pt-2 break-words">
              Give your AI team a mission. Watch them plan, code, and review it — in a real workspace and a living pixel office.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4 pt-3">
              <Link
                to="/app"
                className="btn-neo bg-[#d2f832] text-[#0e1017] text-sm px-8 py-3.5 font-bold uppercase tracking-wider shadow-neo justify-center text-center"
              >
                <span>OPEN DAFTAR →</span>
              </Link>

              <button
                type="button"
                onClick={openOfficePopout}
                className="btn-neo bg-white text-[#0e1017] text-sm px-7 py-3.5 font-bold uppercase tracking-wider flex items-center justify-center gap-2 shadow-neo"
              >
                <span>WATCH DEMO</span>
                <Play className="w-3.5 h-3.5 fill-[#0e1017] text-[#0e1017]" />
              </button>
            </div>
          </div>

          {/* Right Column: Seamless Pixel Art Office Cutaway matching Reference 01 */}
          <div className="lg:col-span-6 relative min-w-0 w-full flex items-center justify-center">
            <IsometricOfficeIllustration
              onExploreOffice={openOfficePopout}
              className="w-full"
            />
          </div>
        </div>

        {/* 4-Step Bottom Process Strip Matching Reference 01 Exactly */}
        <section className="mt-14 pt-8 border-t-2 border-[#0e1017]/20">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#0e1017]/20">
            {/* Step 01: PLAN */}
            <div className="p-4 sm:px-6 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-condensed text-2xl font-black text-[#0e1017]">01</span>
                  <span className="font-condensed text-lg font-black uppercase text-[#0e1017] tracking-wider">
                    PLAN
                  </span>
                </div>
                <p className="text-xs text-[#0e1017]/80 mt-1 font-medium">
                  Break down your idea.
                </p>
              </div>
              <img
                src={plannerAvatar}
                alt="Plan Agent"
                className="w-10 h-11 object-contain pixelated shrink-0"
                style={{ imageRendering: "pixelated" }}
              />
            </div>

            {/* Step 02: EXECUTE */}
            <div className="p-4 sm:px-6 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-condensed text-2xl font-black text-[#0e1017]">02</span>
                  <span className="font-condensed text-lg font-black uppercase text-[#0e1017] tracking-wider">
                    EXECUTE
                  </span>
                </div>
                <p className="text-xs text-[#0e1017]/80 mt-1 font-medium">
                  Your AI team gets to work.
                </p>
              </div>
              <img
                src={engineerAvatar}
                alt="Execute Agent"
                className="w-10 h-11 object-contain pixelated shrink-0"
                style={{ imageRendering: "pixelated" }}
              />
            </div>

            {/* Step 03: REVIEW */}
            <div className="p-4 sm:px-6 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-condensed text-2xl font-black text-[#0e1017]">03</span>
                  <span className="font-condensed text-lg font-black uppercase text-[#0e1017] tracking-wider">
                    REVIEW
                  </span>
                </div>
                <p className="text-xs text-[#0e1017]/80 mt-1 font-medium">
                  You stay in control.
                </p>
              </div>
              <img
                src={reviewerAvatar}
                alt="Review Agent"
                className="w-10 h-11 object-contain pixelated shrink-0"
                style={{ imageRendering: "pixelated" }}
              />
            </div>

            {/* Step 04: DEPLOY */}
            <div className="p-4 sm:px-6 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-condensed text-2xl font-black text-[#0e1017]">04</span>
                  <span className="font-condensed text-lg font-black uppercase text-[#0e1017] tracking-wider">
                    DEPLOY
                  </span>
                </div>
                <p className="text-xs text-[#0e1017]/80 mt-1 font-medium">
                  Turn ideas into real impact.
                </p>
              </div>
              <img
                src={deployerAvatar}
                alt="Deploy Agent"
                className="w-10 h-11 object-contain pixelated shrink-0"
                style={{ imageRendering: "pixelated" }}
              />
            </div>
          </div>
        </section>

        {/* Milestone 1 Truth In Engineering Notice */}
        <section id="product" className="mt-14">
          <div className="border-2 border-[#0e1017] bg-white p-4 sm:p-6 md:p-8 rounded-lg shadow-neo space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#0e1017] shrink-0" />
              <h3 className="font-condensed font-black text-lg sm:text-xl uppercase tracking-wider text-[#0e1017] break-words">
                Truth In Engineering — Platform Architecture
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-[#0e1017]/80 leading-relaxed">
              <div className="space-y-2">
                <div className="font-bold text-[#0e1017] uppercase font-mono text-[11px] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  Live Operational Capabilities
                </div>
                <ul className="space-y-1.5 list-disc list-inside">
                  <li>PostgreSQL durable job leases and fenced mission state machines</li>
                  <li>Real SSE streaming event bus for live run state synchronization</li>
                  <li>Developer command center with active mission queue & task inspection</li>
                  <li>Living 2D Pixel Office with PixiJS v8 camera pan, zoom, and popout window</li>
                </ul>
              </div>
              <div className="space-y-2">
                <div className="font-bold text-[#0e1017] uppercase font-mono text-[11px] flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  Human-in-the-Loop Safeguards
                </div>
                <ul className="space-y-1.5 list-disc list-inside">
                  <li>Mandatory human sign-off on synthesized execution plans</li>
                  <li>Deterministic agent presence (no fake typing or false active claims)</li>
                  <li>Dual first-class surfaces: developer workbench + living pixel office</li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t-2 border-[#0e1017]/20 py-8 px-4 sm:px-6 md:px-12 max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-mono font-bold text-[#0e1017]/70 text-center sm:text-left">
        <div className="flex items-center gap-2">
          <span className="font-sans text-lg font-black text-[#0e1017]">daftar.</span>
          <span>— Your AI Engineering Office</span>
        </div>
        <div>Milestone 1C • Local-First Developer Platform</div>
      </footer>
    </div>
  );
};
