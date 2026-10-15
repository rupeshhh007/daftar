import React, { useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  MessageSquare,
  Terminal,
  FolderGit2,
  Building2,
  CheckSquare,
  Users,
  FileText,
  Activity,
  Settings,
  Plus,
  Search,
  ChevronDown,
} from "lucide-react";
import { useProjects } from "../context/ProjectContext";
import { runtimeApi } from "../api/runtimeClient";
import type { ConversationResponse } from "../types";

export const ProjectSidebar: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentProject, projects, selectProject, previewMode } = useProjects();

  const [projectDropdownOpen, setProjectDropdownOpen] = useState(false);
  const [conversations, setConversations] = useState<ConversationResponse[]>([]);
  const [searchQuery, setSearchQuery] = useState("");

  const projectId = currentProject?.id || "10000000-0000-4000-8000-000000000001";
  const projectName = currentProject?.name || "personal-os";

  const isChat = location.pathname.startsWith("/app/chat");
  const isBuild = location.pathname.startsWith("/app/build");
  const isProjects =
    (location.pathname === "/app" || location.pathname.startsWith("/app/projects")) &&
    !isChat &&
    !isBuild;
  const isDashboard =
    location.pathname === `/app/projects/${projectId}` ||
    location.pathname === `/app/projects/${projectId}/`;
  const isOffice = location.pathname.includes("/office");
  const isMissions = location.pathname.includes("/missions") || location.hash === "#missions";
  const isAgents = location.hash === "#agents";
  const isFiles = location.hash === "#files";
  const isActivity = location.hash === "#activity";

  // Active chat conversation ID
  const chatMatch = location.pathname.match(/\/app\/chat\/([a-f0-9-]+)/);
  const activeConversationId = chatMatch ? chatMatch[1] : null;

  // Active build session ID
  const buildMatch = location.pathname.match(/\/app\/build\/([a-f0-9-]+)/);
  const activeSessionId = buildMatch ? buildMatch[1] : null;

  // Load conversations when on Chat surface
  useEffect(() => {
    if (isChat) {
      let isMounted = true;
      runtimeApi
        .listConversations()
        .then((res) => {
          if (isMounted && res?.items) {
            setConversations(res.items);
          }
        })
        .catch(() => {
          // Fallback or unauthenticated state handled gracefully
        });
      return () => {
        isMounted = false;
      };
    }
  }, [isChat, location.pathname]);

  const withPreview = (path: string) => {
    if (!previewMode) return path;
    const hashIdx = path.indexOf("#");
    if (hashIdx !== -1) {
      const base = path.substring(0, hashIdx);
      const hash = path.substring(hashIdx);
      return `${base}${base.includes("?") ? "&" : "?"}preview=true${hash}`;
    }
    return `${path}${path.includes("?") ? "&" : "?"}preview=true`;
  };

  const handleNewConversation = async () => {
    try {
      const newConv = await runtimeApi.createConversation("New conversation", "gpt-4o");
      navigate(`/app/chat/${newConv.id}`);
    } catch {
      navigate("/app/chat");
    }
  };

  // Group conversations by time
  const filteredConversations = conversations.filter((c) =>
    c.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <aside className="w-64 bg-[#0b0d0f] border-r border-[#1e2333] flex flex-col justify-between shrink-0 font-sans z-30 select-none h-full overflow-hidden">
      <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">
        {/* Brand header matching Reference 01, 02, 04 */}
        <div className="p-4 pb-2 border-b border-[#171922]">
          <div className="flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2 group">
              <div className="w-6 h-6 rounded bg-[#d2f832] flex items-center justify-center font-black text-[#0b0d0f] text-xs">
                D
              </div>
              <span className="font-sans text-xl font-black tracking-tight text-white group-hover:text-[#d2f832] transition-colors">
                Daftar<span className="text-[#d2f832]">.</span>
              </span>
            </Link>
          </div>
          <div className="text-[10px] text-[#5a627a] mt-1 tracking-wide font-sans">
            A brighter, more productive you.
          </div>
        </div>

        {/* Primary Navigation matching Reference 01 & 04 */}
        <nav className="p-3 space-y-1 border-b border-[#171922]">
          {/* Home / Overview */}
          <Link
            to="/"
            className="flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-semibold text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722] transition-all"
          >
            <LayoutDashboard className="w-4 h-4 shrink-0 text-[#8d93a5]" />
            <span>Home</span>
          </Link>

          {/* Daftar Live */}
          <Link
            to={withPreview(`/app/projects/${projectId}/office`)}
            aria-label="Office"
            className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
              isOffice
                ? "bg-[#d2f832] text-[#0b0d0f] font-bold shadow-sm"
                : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
            }`}
          >
            <div className="flex items-center gap-3">
              <Building2 className={`w-4 h-4 shrink-0 ${isOffice ? "text-[#0b0d0f]" : "text-[#8d93a5]"}`} />
              <span>Daftar Live</span>
            </div>
            <span className={`w-1.5 h-1.5 rounded-full ${isOffice ? "bg-[#0b0d0f]" : "bg-emerald-400"}`} />
          </Link>

          {/* Chat (Surface 1) */}
          <Link
            to="/app/chat"
            className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
              isChat
                ? "bg-[#1c2234] text-[#d2f832] font-bold border border-[#2b354e]"
                : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
            }`}
          >
            <div className="flex items-center gap-3">
              <MessageSquare className={`w-4 h-4 shrink-0 ${isChat ? "text-[#d2f832]" : "text-[#8d93a5]"}`} />
              <span>Chat</span>
            </div>
            {isChat && <span className="w-1.5 h-1.5 rounded-full bg-[#d2f832]" />}
          </Link>

          {/* Build (Surface 2) */}
          <Link
            to="/app/build"
            className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
              isBuild
                ? "bg-[#1c2234] text-[#d2f832] font-bold border border-[#2b354e]"
                : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
            }`}
          >
            <div className="flex items-center gap-3">
              <Terminal className={`w-4 h-4 shrink-0 ${isBuild ? "text-[#d2f832]" : "text-[#8d93a5]"}`} />
              <span>Build</span>
            </div>
            {isBuild && <span className="w-1.5 h-1.5 rounded-full bg-[#d2f832]" />}
          </Link>

          {/* Projects */}
          <Link
            to={withPreview("/app")}
            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
              isProjects && !isDashboard && !isMissions
                ? "bg-[#1c2234] text-[#d2f832] font-bold"
                : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
            }`}
          >
            <FolderGit2 className="w-4 h-4 shrink-0 text-[#8d93a5]" />
            <span>Projects</span>
          </Link>

          {/* Missions */}
          <Link
            to={withPreview(`/app/projects/${projectId}#missions`)}
            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
              isMissions
                ? "bg-[#1c2234] text-[#d2f832] font-bold"
                : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
            }`}
          >
            <CheckSquare className="w-4 h-4 shrink-0 text-[#8d93a5]" />
            <span>Missions</span>
          </Link>
        </nav>

        {/* Contextual Sub-Rail: CHAT Surface History */}
        {isChat && (
          <div className="p-3 flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between px-1 mb-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#5a627a]">
                Conversations
              </span>
              <button
                type="button"
                onClick={handleNewConversation}
                className="p-1 rounded bg-[#141722] hover:bg-[#1e2333] text-[#8d93a5] hover:text-[#d2f832] transition-colors"
                title="New conversation"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Search filter */}
            <div className="relative mb-2">
              <Search className="w-3.5 h-3.5 text-[#5a627a] absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search conversations..."
                className="w-full bg-[#12141c] border border-[#1e2333] rounded-md py-1.5 pl-8 pr-3 text-xs text-[#edebe6] placeholder-[#5a627a] focus:outline-none focus:border-[#d2f832]/50"
              />
            </div>

            {/* Conversation list */}
            <div className="flex-1 overflow-y-auto space-y-1 pr-1">
              {filteredConversations.length === 0 ? (
                <div className="text-center py-6 text-xs text-[#5a627a]">
                  <span>No conversations yet</span>
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  return (
                    <Link
                      key={conv.id}
                      to={`/app/chat/${conv.id}`}
                      className={`group flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors ${
                        isActive
                          ? "bg-[#181c28] text-[#edebe6] font-semibold border border-[#2b334a]"
                          : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#12141c]"
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-[#d2f832]" : "text-[#5a627a]"}`} />
                        <span className="truncate">{conv.title}</span>
                      </div>
                      {isActive && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#d2f832] shrink-0" />
                      )}
                    </Link>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Contextual Sub-Rail: BUILD Surface Sessions */}
        {isBuild && (
          <div className="p-3 flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between px-1 mb-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#5a627a]">
                Recent Sessions
              </span>
              <Link
                to="/app/build"
                className="p-1 rounded bg-[#141722] hover:bg-[#1e2333] text-[#8d93a5] hover:text-[#d2f832] transition-colors"
                title="New session"
              >
                <Plus className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              <Link
                to="/app/build"
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors ${
                  !activeSessionId
                    ? "bg-[#181c28] text-[#edebe6] font-semibold border border-[#2b334a]"
                    : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#12141c]"
                }`}
              >
                <Terminal className="w-3.5 h-3.5 text-[#d2f832] shrink-0" />
                <span className="truncate">Controlled Codex Workspace</span>
              </Link>
            </div>
          </div>
        )}

        {/* Contextual Sub-Rail: PROJECTS Surface Navigation */}
        {isProjects && (
          <div className="p-3 flex-1 flex flex-col min-h-0 space-y-1">
            {/* Project Selector pill */}
            <div className="relative mb-2">
              <button
                type="button"
                onClick={() => setProjectDropdownOpen((prev) => !prev)}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#141722] hover:bg-[#1a1e2d] border border-[#222738] text-xs font-semibold text-[#edebe6] transition-colors"
              >
                <div className="flex items-center gap-2 truncate">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                  <span className="truncate">{projectName}</span>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[#8d93a5] shrink-0" />
              </button>

              {projectDropdownOpen && (
                <div className="absolute top-full left-0 w-full mt-1.5 bg-[#141722] border border-[#2b3145] rounded-lg shadow-2xl py-1 z-50">
                  {projects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        selectProject(p.id);
                        setProjectDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between hover:bg-[#1f2436] transition-colors ${
                        p.id === currentProject?.id ? "text-[#d2f832] font-bold" : "text-[#edebe6]"
                      }`}
                    >
                      <span className="truncate">{p.name}</span>
                      {p.id === currentProject?.id && <span className="text-[10px]">●</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Sub-nav items */}
            <Link
              to={withPreview(`/app/projects/${projectId}`)}
              className={`flex items-center gap-3 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                isDashboard && !isOffice && !isMissions
                  ? "bg-[#1c2234] text-[#d2f832] font-bold"
                  : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
              }`}
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span>Dashboard</span>
            </Link>

            <Link
              to={withPreview(`/app/projects/${projectId}#agents`)}
              className={`flex items-center gap-3 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                isAgents
                  ? "bg-[#1c2234] text-[#d2f832] font-bold"
                  : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>Agents</span>
            </Link>

            <Link
              to={withPreview(`/app/projects/${projectId}/office`)}
              className={`flex items-center justify-between px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                isOffice
                  ? "bg-[#1c2234] text-[#d2f832] font-bold"
                  : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
              }`}
            >
              <div className="flex items-center gap-3">
                <Building2 className="w-4 h-4 shrink-0" />
                <span>Office</span>
              </div>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            </Link>

            <Link
              to={withPreview(`/app/projects/${projectId}#files`)}
              className={`flex items-center gap-3 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                isFiles
                  ? "bg-[#1c2234] text-[#d2f832] font-bold"
                  : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
              }`}
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>Files</span>
            </Link>

            <Link
              to={withPreview(`/app/projects/${projectId}#activity`)}
              className={`flex items-center gap-3 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                isActivity
                  ? "bg-[#1c2234] text-[#d2f832] font-bold"
                  : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
              }`}
            >
              <Activity className="w-4 h-4 shrink-0" />
              <span>Activity</span>
            </Link>
          </div>
        )}
      </div>

      {/* Restrained Cozy Pixel Artwork at Sidebar Base matching Reference 01, 02, 04 */}
      <div className="px-3 pt-2 select-none">
        <div className="relative rounded-lg overflow-hidden border border-[#1e2333] shadow-md group">
          <img
            src="/assets/cozy_pixel_desk.png"
            alt="Daftar cozy studio"
            className="w-full h-24 object-cover pixelated filter brightness-90 group-hover:brightness-100 transition-all"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0c0e14] via-transparent to-transparent opacity-80" />
          <div className="absolute bottom-1.5 left-2.5 right-2 flex items-center justify-between text-[10px] text-[#edebe6] font-mono">
            <span className="truncate">Cozy Studio</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
          </div>
        </div>
      </div>

      {/* Bottom Profile Account matching Reference 01, 02, 03 */}
      <div className="p-3 border-t border-[#1e2333] flex items-center justify-between bg-[#0e1017]">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/assets/avatars/user_avatar.png"
            alt="rupesh avatar"
            className="w-8 h-8 rounded-lg pixelated border border-[#2a3045] shrink-0"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = "none";
            }}
          />
          <div className="truncate">
            <div className="text-xs font-bold text-[#edebe6] truncate leading-tight">
              rupesh
            </div>
            <div className="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>ChatGPT Plan</span>
            </div>
          </div>
        </div>

        <Link
          to={withPreview("/app/settings")}
          className="text-[#8d93a5] hover:text-white transition-colors p-1 rounded hover:bg-[#1e2333]"
          title="Settings"
        >
          <Settings className="w-4 h-4" />
        </Link>
      </div>
    </aside>
  );
};
