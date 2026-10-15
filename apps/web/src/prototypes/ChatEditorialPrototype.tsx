import React, { useState } from "react";
import { PrototypeSidebar } from "./PrototypeSidebar";
import {
  Plus,
  Search,
  Paperclip,
  ArrowRight,
  ChevronDown,
  Copy,
  Check,
  Sparkles,
  GitFork,
} from "lucide-react";

export const ChatEditorialPrototype: React.FC = () => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [selectedChatId, setSelectedChatId] = useState("task-queue");
  const [selectedModel, setSelectedModel] = useState("GPT-6.1-Sol");
  const [inputMessage, setInputMessage] = useState("");

  const handleCopyCode = () => {
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const conversations = [
    {
      group: "Today",
      items: [
        {
          id: "task-queue",
          title: "Designing a reliable task queue",
          snippet: "Let's design a production-ready...",
          time: "13:52",
        },
        {
          id: "db-indexing",
          title: "Database indexing strategies",
          snippet: "Explain indexing in Postgres...",
          time: "11:24",
        },
        {
          id: "system-design",
          title: "System design: chat application",
          snippet: "How would you design a real-time...",
          time: "10:11",
        },
      ],
    },
    {
      group: "Yesterday",
      items: [
        {
          id: "spring-boot",
          title: "Spring Boot deployment",
          snippet: "Help me with Docker deployment...",
          time: "22:16",
        },
        {
          id: "api-auth",
          title: "API authentication flow",
          snippet: "How to implement secure JWT...",
          time: "18:03",
        },
        {
          id: "btree-lsm",
          title: "Difference between B-tree and LSM",
          snippet: "When to use each and tradeoffs...",
          time: "15:44",
        },
      ],
    },
    {
      group: "Last 7 days",
      items: [
        {
          id: "os-notes",
          title: "Operating systems notes",
          snippet: "Explain page replacement algorithms...",
          time: "Oct 12",
        },
        {
          id: "networks",
          title: "Computer networks summary",
          snippet: "Summarize sliding window and ARQ...",
          time: "Oct 11",
        },
        {
          id: "hackathon",
          title: "Hackathon idea brainstorming",
          snippet: "Ideas for multi-agent systems...",
          time: "Oct 10",
        },
        {
          id: "react-perf",
          title: "React performance optimisation",
          snippet: "How to reduce re-renders in React...",
          time: "Oct 09",
        },
      ],
    },
  ];

  return (
    <div className="flex h-screen w-full bg-[#F5F1E8] text-[#111310] font-sans overflow-hidden select-none">
      {/* Global Dark Navigation Rail */}
      <PrototypeSidebar activeItem="chat" />

      {/* Column 2: Warm Paper Conversation Index Rail */}
      <div className="w-[260px] sm:w-[280px] bg-[#F5F1E8] border-r border-[#DDD9CF] flex flex-col shrink-0 h-full">
        {/* Header with Title and + Button */}
        <div className="p-4 pb-2 flex items-center justify-between">
          <h2 className="font-serif text-xl font-bold tracking-tight text-[#111310]">
            Conversations
          </h2>
          <button
            type="button"
            className="w-7 h-7 rounded-lg hover:bg-[#EAE5D9] border border-transparent hover:border-[#DDD9CF] flex items-center justify-center text-[#111310] transition-colors"
            title="New conversation"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
          </button>
        </div>

        {/* Search Input */}
        <div className="px-4 py-2">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[#8C887E] absolute left-3 pointer-events-none" />
            <input
              type="text"
              placeholder="Search conversations..."
              className="w-full pl-8 pr-10 py-1.5 bg-[#EAE5D9]/60 hover:bg-[#EAE5D9] focus:bg-white border border-[#DDD9CF] rounded-lg text-xs text-[#111310] placeholder-[#8C887E] focus:outline-none focus:border-[#111310] transition-colors"
            />
            <span className="absolute right-2.5 px-1.5 py-0.5 rounded text-[10px] font-mono text-[#8C887E] bg-[#DDD9CF]/60">
              ⌘K
            </span>
          </div>
        </div>

        {/* Categorized Conversation List */}
        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-4">
          {conversations.map((cat) => (
            <div key={cat.group} className="space-y-1">
              <div className="px-2 py-1 text-[11px] font-mono font-medium text-[#8C887E] uppercase tracking-wider">
                {cat.group}
              </div>
              <div className="space-y-1">
                {cat.items.map((item) => {
                  const isSelected = selectedChatId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedChatId(item.id)}
                      className={`w-full text-left p-2.5 rounded-xl transition-all block ${
                        isSelected
                          ? "bg-[#D2F832] text-[#111310] shadow-sm font-medium"
                          : "hover:bg-[#ECE7DC] text-[#111310]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <span
                          className={`text-xs font-semibold truncate ${
                            isSelected ? "text-[#111310]" : "text-[#111310]"
                          }`}
                        >
                          {item.title}
                        </span>
                        <span
                          className={`text-[10px] font-mono shrink-0 ${
                            isSelected ? "text-[#111310]/80 font-bold" : "text-[#8C887E]"
                          }`}
                        >
                          {item.time}
                        </span>
                      </div>
                      <div
                        className={`text-[11px] truncate ${
                          isSelected ? "text-[#111310]/80" : "text-[#6E6B63]"
                        }`}
                      >
                        {item.snippet}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Column 3: The Thinking Room (Main Reading Canvas) */}
      <div className="flex-1 flex flex-col min-w-0 h-full bg-[#F5F1E8] relative overflow-hidden">
        {/* Top Editorial Header Banner matching Reference 01 */}
        <header className="px-5 py-3.5 sm:px-6 sm:py-4 border-b border-[#DDD9CF] flex items-center justify-between shrink-0 bg-[#F5F1E8]">
          <div className="space-y-0.5 min-w-0">
            <div className="text-[10px] sm:text-[11px] font-mono tracking-wider uppercase text-[#8C887E]">
              01 / CHAT
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold tracking-tight text-[#111310] flex items-center whitespace-nowrap">
              <span>The thinking room</span>
              <span className="w-2.5 h-2.5 rounded-full bg-[#D2F832] inline-block ml-1.5" />
            </h1>
          </div>

          {/* Right Side: Editorial Motto & Cozy Pixel Panorama Frame */}
          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <div className="hidden xl:block text-right">
              <div className="text-[9px] font-mono uppercase tracking-widest text-[#8C887E]">
                A BRIGHTER,
              </div>
              <div className="text-[9px] font-mono uppercase tracking-widest text-[#8C887E]">
                MORE PRODUCTIVE YOU.
              </div>
            </div>

            {/* Framed Pixel Art Studio Strip */}
            <div className="hidden md:block relative w-40 lg:w-56 xl:w-64 h-12 lg:h-14 rounded-xl overflow-hidden border border-[#DDD9CF] shadow-sm shrink-0 bg-[#0E1017]">
              <img
                src="/assets/cozy_pixel_desk.png"
                alt="Cozy Studio Vignette"
                className="w-full h-full object-cover pixelated opacity-95"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-black/20" />
            </div>
          </div>
        </header>

        {/* Reading & Thinking Stream */}
        <div className="flex-1 overflow-y-auto px-6 sm:px-10 md:px-14 py-6 space-y-6">
          <div className="max-w-3xl mx-auto space-y-6">
            {/* Model Indicator Strip */}
            <div className="flex justify-end">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EAE5D9]/80 border border-[#DDD9CF] text-xs font-mono font-medium text-[#111310]">
                <span className="w-2 h-2 rounded-full bg-[#2BB864]" />
                <span>{selectedModel}</span>
                <ChevronDown className="w-3 h-3 text-[#8C887E]" />
              </div>
            </div>

            {/* User Message Card */}
            <div className="flex gap-3.5">
              <img
                src="/assets/avatars/user_avatar.png"
                alt="You"
                className="w-8 h-8 rounded-lg pixelated border border-[#DDD9CF] shrink-0 mt-1 shadow-sm"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-bold text-[#111310]">You</span>
                  <span className="text-[10px] font-mono text-[#8C887E]">13:52</span>
                </div>
                <div className="p-4 rounded-2xl bg-[#EAE5D9] border border-[#DDD9CF] text-sm text-[#111310] leading-relaxed shadow-sm font-sans">
                  Let's design a reliable task queue in Python. I need something that can handle
                  retries, failure cases and parallel workers. Can you explain the architecture and
                  show a clean example?
                </div>
              </div>
            </div>

            {/* Assistant (Daftar) Response */}
            <div className="flex gap-3.5">
              {/* Lime Icon Avatar */}
              <div className="w-8 h-8 rounded-lg bg-[#D2F832] border border-[#111310] flex items-center justify-center text-[#111310] shrink-0 mt-1 shadow-sm">
                <Sparkles className="w-4 h-4 stroke-[2.5]" />
              </div>

              <div className="flex-1 min-w-0 space-y-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#111310]">Daftar</span>
                  <span className="text-[10px] font-mono text-[#8C887E]">13:52</span>
                </div>

                <p className="text-sm text-[#111310] leading-relaxed">
                  Absolutely. Let's design a reliable task queue with a focus on simplicity,
                  correctness, and production readiness.
                </p>

                {/* Section 1: Architecture Overview */}
                <div className="space-y-2.5">
                  <h3 className="font-sans text-base font-bold text-[#111310] tracking-tight">
                    1. Architecture Overview
                  </h3>
                  <p className="text-sm text-[#111310] leading-relaxed">
                    The system will have a <span className="font-semibold text-blue-700">producer</span> that enqueues tasks, multiple{" "}
                    <span className="font-semibold text-blue-700">worker</span> processes that consume and execute tasks, and a persistent{" "}
                    <span className="font-semibold text-blue-700">backend</span> (PostgreSQL) to ensure durability, retries and failure recovery.
                  </p>

                  {/* Architecture Diagram Card */}
                  <div className="rounded-xl border border-[#DDD9CF] bg-[#EAE5D9]/60 p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs text-[#6E6B63]">
                      <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold">
                        <GitFork className="w-3.5 h-3.5" />
                        <span>High-level architecture</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="flex items-center gap-1 text-[11px] hover:text-[#111310] transition-colors"
                      >
                        {copiedCode ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedCode ? "Copied" : "Copy"}</span>
                      </button>
                    </div>

                    {/* Flow Diagram Boxes */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                      <div className="p-3 rounded-lg bg-white border border-[#DDD9CF] text-center shadow-xs">
                        <div className="text-xs font-bold text-[#111310]">Producer</div>
                        <div className="text-[10px] text-[#8C887E] mt-0.5">(Enqueue tasks)</div>
                      </div>

                      <div className="p-3 rounded-lg bg-[#E8F89A] border border-[#C5DC58] text-center shadow-xs">
                        <div className="text-xs font-bold text-[#111310]">PostgreSQL</div>
                        <div className="text-[10px] text-[#55601F] mt-0.5">(Task Queue Table)</div>
                      </div>

                      <div className="p-3 rounded-lg bg-white border border-[#DDD9CF] text-center shadow-xs">
                        <div className="text-xs font-bold text-[#111310]">Workers</div>
                        <div className="text-[10px] text-[#8C887E] mt-0.5">(Concurrent consumers)</div>
                      </div>

                      <div className="p-3 rounded-lg bg-white border border-[#DDD9CF] text-center shadow-xs">
                        <div className="text-xs font-bold text-[#111310]">Task Execution</div>
                        <div className="text-[10px] text-[#8C887E] mt-0.5">(Retries, Backoff, Failures)</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section 2: Database Schema */}
                <div className="space-y-2.5 pt-2">
                  <h3 className="font-sans text-base font-bold text-[#111310] tracking-tight">
                    2. Database Schema
                  </h3>
                  <p className="text-sm text-[#111310] leading-relaxed">
                    A minimal schema to store tasks and their state.
                  </p>

                  {/* Syntax-Highlighted SQL Code Block */}
                  <div className="rounded-xl border border-[#DDD9CF] bg-[#EAE5D9]/70 overflow-hidden shadow-xs">
                    <div className="px-3.5 py-2 border-b border-[#DDD9CF] flex items-center justify-between bg-[#E3DEC3]/60 text-xs">
                      <span className="font-mono text-[11px] font-bold text-[#6E6B63]">SQL</span>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="flex items-center gap-1 font-mono text-[11px] text-[#6E6B63] hover:text-[#111310] transition-colors"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </button>
                    </div>

                    <div className="p-4 font-mono text-xs leading-relaxed overflow-x-auto text-[#111310]">
                      <div className="table w-full">
                        <div className="table-row">
                          <span className="table-cell pr-4 select-none text-[#A8A499] text-right w-6">1</span>
                          <span className="table-cell"><span className="text-blue-700 font-bold">CREATE TABLE</span> task_queue (</span>
                        </div>
                        <div className="table-row">
                          <span className="table-cell pr-4 select-none text-[#A8A499] text-right w-6">2</span>
                          <span className="table-cell pl-4">id <span className="text-purple-700 font-semibold">BIGSERIAL PRIMARY KEY</span>,</span>
                        </div>
                        <div className="table-row">
                          <span className="table-cell pr-4 select-none text-[#A8A499] text-right w-6">3</span>
                          <span className="table-cell pl-4">task_type <span className="text-purple-700 font-semibold">TEXT NOT NULL</span>,</span>
                        </div>
                        <div className="table-row">
                          <span className="table-cell pr-4 select-none text-[#A8A499] text-right w-6">4</span>
                          <span className="table-cell pl-4">payload <span className="text-purple-700 font-semibold">JSONB NOT NULL</span>,</span>
                        </div>
                        <div className="table-row">
                          <span className="table-cell pr-4 select-none text-[#A8A499] text-right w-6">5</span>
                          <span className="table-cell pl-4">status <span className="text-purple-700 font-semibold">TEXT NOT NULL DEFAULT</span> <span className="text-emerald-700">'pending'</span>, <span className="text-[#8C887E] italic">-- pending | executing | completed | failed</span></span>
                        </div>
                        <div className="table-row">
                          <span className="table-cell pr-4 select-none text-[#A8A499] text-right w-6">6</span>
                          <span className="table-cell pl-4">attempts <span className="text-purple-700 font-semibold">INT NOT NULL DEFAULT</span> <span className="text-amber-700">0</span>,</span>
                        </div>
                        <div className="table-row">
                          <span className="table-cell pr-4 select-none text-[#A8A499] text-right w-6">7</span>
                          <span className="table-cell pl-4">max_attempts <span className="text-purple-700 font-semibold">INT NOT NULL DEFAULT</span> <span className="text-amber-700">5</span>,</span>
                        </div>
                        <div className="table-row">
                          <span className="table-cell pr-4 select-none text-[#A8A499] text-right w-6">8</span>
                          <span className="table-cell pl-4">available_at <span className="text-purple-700 font-semibold">TIMESTAMP NOT NULL DEFAULT</span> <span className="text-blue-700 font-semibold">NOW()</span></span>
                        </div>
                        <div className="table-row">
                          <span className="table-cell pr-4 select-none text-[#A8A499] text-right w-6">9</span>
                          <span className="table-cell">);</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Composer anchored neatly to Reading Room */}
        <div className="p-4 border-t border-[#DDD9CF] bg-[#F5F1E8]">
          <div className="max-w-3xl mx-auto rounded-2xl bg-white border border-[#DDD9CF] shadow-md flex items-center p-2 pl-3 gap-2 focus-within:border-[#111310] transition-colors">
            <button
              type="button"
              className="p-1.5 text-[#8C887E] hover:text-[#111310] transition-colors rounded-lg"
              title="Attach context or file"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <input
              type="text"
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              placeholder="Ask anything..."
              className="flex-1 bg-transparent border-none text-sm text-[#111310] placeholder-[#8C887E] focus:outline-none font-sans px-1"
            />

            <div className="flex items-center gap-2 shrink-0">
              {/* Model Pill */}
              <button
                type="button"
                onClick={() => setSelectedModel(selectedModel === "GPT-6.1-Sol" ? "GPT-5-Turbo" : "GPT-6.1-Sol")}
                className="hidden xs:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EAE5D9]/80 hover:bg-[#DDD9CF] border border-[#DDD9CF] text-xs font-mono font-medium text-[#111310] transition-colors"
                title="Toggle model"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864]" />
                <span>{selectedModel}</span>
                <ChevronDown className="w-3 h-3 text-[#8C887E]" />
              </button>

              {/* Chartreuse Send Button */}
              <button
                type="button"
                className="w-8 h-8 rounded-lg bg-[#D2F832] hover:bg-[#C2E822] text-[#111310] flex items-center justify-center transition-all shadow-sm active:scale-95"
                title="Send message"
              >
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
