import React, { useState, useEffect, useRef, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Square,
  Sparkles,
  Trash2,
  Edit3,
  Download,
  AlertCircle,
  ExternalLink,
  ChevronDown,
  Plus,
  Layers,
  Check,
  Lock,
  Search,
  Paperclip,
  ArrowRight,
  PanelLeft,
  X,
} from "lucide-react";
import { runtimeApi, type ChatStreamEvent } from "../api/runtimeClient";
import { MarkdownContent } from "../components/MarkdownContent";
import type {
  ConversationDetailResponse,
  ConversationResponse,
  ChatMessageResponse,
  ModelChoice,
  ConnectionStatusResponse,
} from "../types";

export const ChatPage: React.FC = () => {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();

  // State
  const [conversation, setConversation] = useState<ConversationDetailResponse | null>(null);
  const [conversationsList, setConversationsList] = useState<ConversationResponse[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [messages, setMessages] = useState<ChatMessageResponse[]>([]);
  const [inputText, setInputText] = useState("");
  const [models, setModels] = useState<ModelChoice[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [connection, setConnection] = useState<ConnectionStatusResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamStatus, setStreamStatus] = useState<"idle" | "streaming" | "reconnecting">("idle");
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameTitle, setRenameTitle] = useState("");
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [switchModelModalOpen, setSwitchModelModalOpen] = useState<{ open: boolean; targetModel: string } | null>(null);
  const [showRightPanel, setShowRightPanel] = useState(false);
  const [showLeftRail, setShowLeftRail] = useState(true);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const sseCleanupRef = useRef<(() => void) | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const suppressNextLoadRef = useRef<string | null>(null);
  const inFlightAssistantIdRef = useRef<string | null>(null);

  // Auto-scroll to bottom of conversation
  const scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    if (typeof messagesEndRef.current?.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({ behavior });
    }
  };

  // Refresh conversations list
  const refreshConversationsList = async () => {
    try {
      const res = await runtimeApi.listConversations();
      if (res && Array.isArray(res.items)) {
        setConversationsList(res.items);
      }
    } catch {
      // Ignored if offline or unauthorized
    }
  };

  // Bootstrap session and fetch connection, models & conversations list
  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        await runtimeApi.ensureSession();
        if (!active) return;

        const [connRes, modelsRes, convListRes] = await Promise.allSettled([
          runtimeApi.getConnectionStatus(),
          runtimeApi.getModels(),
          runtimeApi.listConversations(),
        ]);

        if (connRes.status === "fulfilled" && active) {
          setConnection(connRes.value);
        }
        if (modelsRes.status === "fulfilled" && active && modelsRes.value.items.length > 0) {
          setModels(modelsRes.value.items);
          setSelectedModel((prev) => prev || modelsRes.value.items[0].slug);
        }
        if (convListRes.status === "fulfilled" && active && convListRes.value.items) {
          setConversationsList(convListRes.value.items);
        }
      } catch (err) {
        if (active) {
          setErrorBanner((err as Error).message || "Failed to initialize runtime session");
        }
      }
    }

    bootstrap();

    return () => {
      active = false;
      if (sseCleanupRef.current) {
        sseCleanupRef.current();
        sseCleanupRef.current = null;
      }
    };
  }, []);

  // Load conversation details when conversationId changes
  useEffect(() => {
    if (!conversationId) {
      setConversation(null);
      setMessages([]);
      return;
    }

    // If navigation was triggered by atomic first-message submission, do not overwrite in-flight state
    if (suppressNextLoadRef.current === conversationId) {
      suppressNextLoadRef.current = null;
      refreshConversationsList();
      return;
    }

    let isMounted = true;
    setIsLoading(true);
    setErrorBanner(null);

    runtimeApi
      .getConversation(conversationId)
      .then((detail) => {
        if (!isMounted) return;
        setConversation(detail);
        if (detail.model) {
          setSelectedModel(detail.model);
        }

        const activeStreamingId = inFlightAssistantIdRef.current;
        setMessages((prev) => {
          if (!activeStreamingId) {
            return detail.messages || [];
          }
          // Protect in-flight streaming assistant message from being wiped by stale snapshot
          const serverMsgs = detail.messages || [];
          const hasStreamingInServer = serverMsgs.some((m) => m.id === activeStreamingId);
          if (hasStreamingInServer) {
            return serverMsgs.map((sm) => {
              if (sm.id === activeStreamingId) {
                const inMem = prev.find((m) => m.id === activeStreamingId);
                return inMem ? { ...sm, content: inMem.content || sm.content, state: "STREAMING" } : sm;
              }
              return sm;
            });
          }
          return prev;
        });

        setIsLoading(false);
        setTimeout(() => scrollToBottom("auto"), 50);

        // Check if last message is pending/streaming to resume SSE if not already subscribed
        const lastMsg = detail.messages?.[detail.messages.length - 1];
        if (
          lastMsg &&
          lastMsg.role === "ASSISTANT" &&
          (lastMsg.state === "STREAMING" || lastMsg.state === "PENDING") &&
          !sseCleanupRef.current
        ) {
          resumeStream(lastMsg.id);
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        setIsLoading(false);
        setErrorBanner((err as Error).message || "Failed to load conversation");
      });

    return () => {
      isMounted = false;
      if (sseCleanupRef.current && suppressNextLoadRef.current !== conversationId) {
        sseCleanupRef.current();
        sseCleanupRef.current = null;
      }
    };
  }, [conversationId]);

  // Resume streaming for an active assistant message
  const resumeStream = (assistantMsgId: string) => {
    if (sseCleanupRef.current) {
      sseCleanupRef.current();
      sseCleanupRef.current = null;
    }

    setIsStreaming(true);
    setStreamStatus("streaming");
    setStreamingMessageId(assistantMsgId);
    inFlightAssistantIdRef.current = assistantMsgId;

    const streamUrl = `/api/v1/runtime/chat/messages/${assistantMsgId}/stream`;
    const cleanup = runtimeApi.subscribeChatMessage(
      streamUrl,
      (event: ChatStreamEvent) => {
        handleChatStreamEvent(event, assistantMsgId);
      },
      (_err, isReconnecting) => {
        if (isReconnecting) {
          setStreamStatus("reconnecting");
        } else {
          setStreamStatus("idle");
          setIsStreaming(false);
          setStreamingMessageId(null);
          inFlightAssistantIdRef.current = null;
        }
      }
    );

    sseCleanupRef.current = cleanup;
  };

  // Process SSE events: snapshot, delta, completed, failed, cancelled, interrupted
  const handleChatStreamEvent = (event: ChatStreamEvent, assistantMsgId: string) => {
    setMessages((prev) => {
      return prev.map((msg) => {
        if (msg.id !== assistantMsgId) return msg;

        if (event.type === "chat.snapshot") {
          return {
            ...msg,
            content: typeof event.content === "string" ? event.content : msg.content,
            state: "STREAMING",
          };
        }

        if (event.type === "chat.delta" && event.delta) {
          return {
            ...msg,
            content: msg.content + event.delta,
            state: "STREAMING",
          };
        }

        if (event.type === "chat.completed") {
          if (sseCleanupRef.current) {
            sseCleanupRef.current();
            sseCleanupRef.current = null;
          }
          setIsStreaming(false);
          setStreamStatus("idle");
          setStreamingMessageId(null);
          inFlightAssistantIdRef.current = null;
          return {
            ...msg,
            content: typeof event.content === "string" ? event.content : msg.content,
            state: "COMPLETED",
            completed_at: new Date().toISOString(),
          };
        }

        if (event.type === "chat.interrupted") {
          if (sseCleanupRef.current) {
            sseCleanupRef.current();
            sseCleanupRef.current = null;
          }
          setIsStreaming(false);
          setStreamStatus("idle");
          setStreamingMessageId(null);
          inFlightAssistantIdRef.current = null;
          return {
            ...msg,
            state: "INTERRUPTED",
            error_code: event.error_code || "SLOW_SUBSCRIBER",
          };
        }

        if (event.type === "chat.failed") {
          if (sseCleanupRef.current) {
            sseCleanupRef.current();
            sseCleanupRef.current = null;
          }
          setIsStreaming(false);
          setStreamStatus("idle");
          setStreamingMessageId(null);
          inFlightAssistantIdRef.current = null;
          return {
            ...msg,
            state: "FAILED",
            error_code: event.error_code || "PROVIDER_FAILURE",
          };
        }

        if (event.type === "chat.cancelled") {
          if (sseCleanupRef.current) {
            sseCleanupRef.current();
            sseCleanupRef.current = null;
          }
          setIsStreaming(false);
          setStreamStatus("idle");
          setStreamingMessageId(null);
          inFlightAssistantIdRef.current = null;
          return {
            ...msg,
            state: "CANCELLED",
          };
        }

        return msg;
      });
    });

    scrollToBottom();
  };

  // Send message
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const content = inputText.trim();
    if (!content || isStreaming) return;

    setInputText("");
    setErrorBanner(null);

    let activeConvId = conversationId;

    try {
      // If no conversation active, create one atomically
      if (!activeConvId) {
        const titleSnippet = content.length > 32 ? content.slice(0, 32) + "..." : content;
        const newConv = await runtimeApi.createConversation(titleSnippet, selectedModel);
        activeConvId = newConv.id;
        suppressNextLoadRef.current = newConv.id;
        setConversation({
          ...newConv,
          messages: [],
        });
        setSelectedModel(newConv.model);
        refreshConversationsList();
        navigate(`/app/chat/${newConv.id}`, { replace: true });
      }

      // Optimistic user and assistant placeholders with temporary client UUIDs
      const tempUserId = crypto.randomUUID();
      const tempAssistantId = crypto.randomUUID();

      const tempUserMsg: ChatMessageResponse = {
        id: tempUserId,
        conversation_id: activeConvId,
        role: "USER",
        content,
        seq: messages.length + 1,
        state: "COMPLETED",
        created_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
        error_code: null,
      };

      const tempAssistantMsg: ChatMessageResponse = {
        id: tempAssistantId,
        conversation_id: activeConvId,
        role: "ASSISTANT",
        content: "",
        seq: messages.length + 2,
        state: "PENDING",
        created_at: new Date().toISOString(),
        completed_at: null,
        error_code: null,
      };

      setMessages((prev) => [...prev, tempUserMsg, tempAssistantMsg]);
      setIsStreaming(true);
      setStreamStatus("streaming");
      setStreamingMessageId(tempAssistantId);
      inFlightAssistantIdRef.current = tempAssistantId;
      setTimeout(() => scrollToBottom(), 50);

      // Call API
      const accepted = await runtimeApi.sendMessage(activeConvId, content);

      // Re-key both user and assistant message IDs to authoritative server IDs
      inFlightAssistantIdRef.current = accepted.assistant_message_id;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id === tempUserId) {
            return { ...m, id: accepted.user_message_id };
          }
          if (m.id === tempAssistantId) {
            return { ...m, id: accepted.assistant_message_id, state: "STREAMING" };
          }
          return m;
        })
      );
      setStreamingMessageId(accepted.assistant_message_id);

      // Subscribe to SSE
      if (sseCleanupRef.current) {
        sseCleanupRef.current();
      }
      const cleanup = runtimeApi.subscribeChatMessage(
        accepted.stream_url,
        (event) => handleChatStreamEvent(event, accepted.assistant_message_id),
        (_err, isReconnecting) => {
          if (isReconnecting) {
            setStreamStatus("reconnecting");
          } else {
            setStreamStatus("idle");
            setIsStreaming(false);
            setStreamingMessageId(null);
            inFlightAssistantIdRef.current = null;
          }
        }
      );
      sseCleanupRef.current = cleanup;
    } catch (err) {
      setIsStreaming(false);
      setStreamStatus("idle");
      setStreamingMessageId(null);
      inFlightAssistantIdRef.current = null;
      const apiErr = err as { code?: string; message: string };
      setErrorBanner(apiErr.message || "Failed to send message");
    }
  };

  // Cancel generation
  const handleCancelGeneration = async () => {
    if (!streamingMessageId) return;
    try {
      await runtimeApi.cancelChatMessage(streamingMessageId);
      if (sseCleanupRef.current) {
        sseCleanupRef.current();
        sseCleanupRef.current = null;
      }
      setIsStreaming(false);
      setStreamStatus("idle");
      setStreamingMessageId(null);
      inFlightAssistantIdRef.current = null;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === streamingMessageId ? { ...m, state: "CANCELLED" } : m
        )
      );
    } catch {
      // handled
    }
  };

  // Rename conversation
  const handleRename = async () => {
    if (!conversation || !renameTitle.trim()) return;
    try {
      const updated = await runtimeApi.renameConversation(conversation.id, renameTitle.trim());
      setConversation((prev) => (prev ? { ...prev, title: updated.title } : prev));
      setIsRenaming(false);
      refreshConversationsList();
    } catch (err) {
      setErrorBanner((err as Error).message || "Failed to rename");
    }
  };

  // Delete conversation
  const handleDeleteConversation = async () => {
    if (!conversation) return;
    if (isStreaming) {
      setErrorBanner("Cannot delete conversation while a message is generating");
      return;
    }
    const confirmed = window.confirm(`Delete conversation "${conversation.title}"?`);
    if (!confirmed) return;

    try {
      await runtimeApi.deleteConversation(conversation.id);
      refreshConversationsList();
      navigate("/app/chat");
    } catch (err) {
      setErrorBanner((err as Error).message || "Failed to delete conversation");
    }
  };

  // OAuth connect
  const handleConnectAuth = async () => {
    try {
      await runtimeApi.startAuth();
      alert("Opening ChatGPT authorization in system browser. Refresh this page once authorized.");
    } catch (err) {
      setErrorBanner((err as Error).message || "Failed to start authorization");
    }
  };

  // OAuth disconnect
  const handleDisconnect = async () => {
    if (!connection?.active_account?.id) return;
    try {
      await runtimeApi.disconnectAuth(connection.active_account.id);
      setConnection((prev) => (prev ? { ...prev, connected: false, active_account: null } : prev));
    } catch (err) {
      setErrorBanner((err as Error).message || "Failed to disconnect");
    }
  };

  // Export conversation as markdown
  const handleExport = () => {
    if (!conversation) return;
    const md = messages
      .map(
        (m) =>
          `### ${m.role === "USER" ? "You" : "Daftar"} (${new Date(m.created_at).toLocaleTimeString()})\n\n${m.content}\n`
      )
      .join("\n---\n\n");
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${conversation.title.replace(/\s+/g, "_")}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const activeModelSlug = conversation?.model || selectedModel;
  const activeModelDisplayName =
    models.find((m) => m.slug === activeModelSlug)?.display_name ||
    activeModelSlug ||
    (models.length > 0 ? models[0].display_name : "No model");

  // Group conversations dynamically by date
  const groupedConversations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = conversationsList.filter((c) =>
      query ? c.title.toLowerCase().includes(query) : true
    );

    const now = Date.now();
    const oneDayMs = 24 * 60 * 60 * 1000;

    const todayItems: ConversationResponse[] = [];
    const yesterdayItems: ConversationResponse[] = [];
    const last7DaysItems: ConversationResponse[] = [];
    const olderItems: ConversationResponse[] = [];

    filtered.forEach((item) => {
      const itemTime = new Date(item.created_at).getTime();
      const diffDays = (now - itemTime) / oneDayMs;

      if (diffDays < 1) {
        todayItems.push(item);
      } else if (diffDays < 2) {
        yesterdayItems.push(item);
      } else if (diffDays < 7) {
        last7DaysItems.push(item);
      } else {
        olderItems.push(item);
      }
    });

    const groups: { label: string; items: ConversationResponse[] }[] = [];
    if (todayItems.length > 0) groups.push({ label: "Today", items: todayItems });
    if (yesterdayItems.length > 0) groups.push({ label: "Yesterday", items: yesterdayItems });
    if (last7DaysItems.length > 0) groups.push({ label: "Last 7 days", items: last7DaysItems });
    if (olderItems.length > 0) groups.push({ label: "Previous", items: olderItems });

    return groups;
  }, [conversationsList, searchQuery]);

  return (
    <div className="flex-1 flex overflow-hidden bg-[#F5F1E8] text-[#111310] font-sans selection:bg-[#D2F832] selection:text-[#111310]">
      {/* Column 2: Warm Paper Conversation Index Rail matching Reference 01 */}
      {showLeftRail && (
        <aside className="w-[260px] sm:w-[280px] bg-[#F5F1E8] border-r border-[#DDD9CF] flex flex-col shrink-0 h-full select-none z-10 transition-all">
          {/* Header with Title and + Button */}
          <div className="p-4 pb-2 flex items-center justify-between">
            <h2 className="font-serif text-xl font-bold tracking-tight text-[#111310]">
              Conversations
            </h2>
            <button
              type="button"
              onClick={() => navigate("/app/chat")}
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
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search conversations..."
                className="w-full pl-8 pr-10 py-1.5 bg-[#EAE5D9]/60 hover:bg-[#EAE5D9] focus:bg-white border border-[#DDD9CF] rounded-lg text-xs text-[#111310] placeholder-[#8C887E] focus:outline-none focus:border-[#111310] transition-colors font-sans"
              />
              <span className="absolute right-2.5 px-1.5 py-0.5 rounded text-[10px] font-mono text-[#8C887E] bg-[#DDD9CF]/60">
                ⌘K
              </span>
            </div>
          </div>

          {/* Categorized Conversation List */}
          <div className="flex-1 overflow-y-auto px-3 py-2 space-y-4">
            {groupedConversations.length > 0 ? (
              groupedConversations.map((group) => (
                <div key={group.label} className="space-y-1">
                  <div className="px-2 py-1 text-[11px] font-mono font-medium text-[#8C887E] uppercase tracking-wider">
                    {group.label}
                  </div>
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const isSelected = conversationId === item.id;
                      const formattedTime = new Date(item.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      });

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => navigate(`/app/chat/${item.id}`)}
                          className={`w-full text-left p-2.5 rounded-xl transition-all block ${
                            isSelected
                              ? "bg-[#D2F832] text-[#111310] shadow-xs font-medium"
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
                              {formattedTime}
                            </span>
                          </div>
                          <div
                            className={`text-[11px] truncate font-mono ${
                              isSelected ? "text-[#111310]/80" : "text-[#8C887E]"
                            }`}
                          >
                            {item.model}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            ) : (
              <div className="py-8 px-2 text-center text-xs text-[#8C887E] font-mono space-y-2">
                <p>No conversations found.</p>
                <button
                  type="button"
                  onClick={() => navigate("/app/chat")}
                  className="text-xs text-[#111310] underline font-medium"
                >
                  Start a new chat
                </button>
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Column 3: The Thinking Room (Main Reading Canvas) matching Reference 01 */}
      <div className="flex-1 flex flex-col min-w-0 h-full bg-[#F5F1E8] relative overflow-hidden">
        {/* Top Editorial Header Banner matching Reference 01 */}
        <header
          className={`border-b border-[#DDD9CF] flex items-center justify-between shrink-0 bg-[#F5F1E8] transition-all select-none ${
            messages.length > 0 ? "px-5 py-2.5 sm:px-6 sm:py-3" : "px-5 py-3.5 sm:px-6 sm:py-4"
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {/* Rail Toggle Button */}
            <button
              type="button"
              onClick={() => setShowLeftRail((prev) => !prev)}
              className="p-1.5 rounded-lg border border-[#DDD9CF] hover:bg-[#EAE5D9] text-[#6E6B63] hover:text-[#111310] transition-colors"
              title="Toggle conversations rail"
            >
              <PanelLeft className="w-4 h-4" />
            </button>

            <div className="space-y-0.5 min-w-0">
              <div className="text-[10px] sm:text-[11px] font-mono tracking-wider uppercase text-[#8C887E]">
                01 / CHAT · <span className="normal-case">Think. Plan. Explore. Together.</span>
              </div>
              <h1
                className={`font-serif ${
                  messages.length > 0
                    ? "text-lg sm:text-2xl"
                    : "text-2xl sm:text-3xl lg:text-4xl"
                } font-bold tracking-tight text-[#111310] flex items-center whitespace-nowrap`}
              >
                <span className="sr-only">Chat — </span>
                <span>The thinking room</span>
                <span className="w-2.5 h-2.5 rounded-full bg-[#D2F832] inline-block ml-1.5" />
                {conversation && (
                  <span className="text-xs sm:text-sm font-mono font-normal text-[#8C887E] ml-2.5 truncate max-w-[240px]">
                    <span>/ </span>
                    <span>{conversation.title}</span>
                  </span>
                )}
              </h1>
            </div>
          </div>

          {/* Right Side: Editorial Motto, Cozy Pixel Panorama Frame & Details Toggle */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden 2xl:block text-right">
              <div className="text-[9px] font-mono uppercase tracking-widest text-[#8C887E]">
                A BRIGHTER,
              </div>
              <div className="text-[9px] font-mono uppercase tracking-widest text-[#8C887E]">
                MORE PRODUCTIVE YOU.
              </div>
            </div>

            {/* Framed Pixel Art Studio Strip */}
            <div className="hidden xl:block relative w-44 lg:w-48 h-10 lg:h-11 rounded-xl overflow-hidden border border-[#DDD9CF] shadow-xs shrink-0 bg-[#0E1017]">
              <img
                src="/assets/cozy_pixel_desk.png"
                alt="Cozy Studio Vignette"
                className="w-full h-full object-cover pixelated opacity-95"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-black/20" />
            </div>

            {/* Conversation Details & Metadata Drawer Toggle */}
            <button
              type="button"
              onClick={() => setShowRightPanel((prev) => !prev)}
              className={`p-1.5 px-2.5 rounded-lg border text-xs transition-colors flex items-center gap-1.5 shadow-xs ${
                showRightPanel
                  ? "bg-[#D2F832] border-[#111310] text-[#111310] font-medium"
                  : "bg-white border-[#DDD9CF] text-[#6E6B63] hover:text-[#111310] hover:border-[#111310]"
              }`}
              title="Toggle conversation details"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden md:inline text-xs">Details</span>
            </button>
          </div>
        </header>

        {/* Error Banner */}
        {errorBanner && (
          <div className="bg-rose-50 border-b border-rose-200 px-4 py-2.5 text-xs text-rose-800 flex items-center justify-between z-20">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-xs text-rose-700 hover:text-rose-900 underline ml-3 font-medium"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Reading & Thinking Stream */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 md:px-12 lg:px-16 py-6 space-y-6">
          <div className="max-w-3xl mx-auto space-y-6">
            {/* Top Stream Status & Model Indicators matching Reference 01 */}
            <div className="flex justify-end items-center gap-2">
              {/* Connection Indicator Pill */}
              <div
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EAE5D9]/80 border border-[#DDD9CF] text-xs font-mono font-medium text-[#111310]"
                title={connection?.connected ? "ChatGPT Plan Connected" : "Not connected"}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    connection?.connected ? "bg-[#2BB864] animate-pulse" : "bg-amber-500"
                  }`}
                />
                <span>{connection?.connected ? "Connected" : "Local"}</span>
              </div>

              {/* Model Picker Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setModelDropdownOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EAE5D9]/80 hover:bg-[#DDD9CF] border border-[#DDD9CF] text-xs font-mono font-medium text-[#111310] transition-colors"
                  title={
                    conversation
                      ? `Locked to ${conversation.model} for this conversation`
                      : "Select model for new chat"
                  }
                >
                  {conversation ? (
                    <Lock className="w-3 h-3 text-amber-700" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-[#2BB864]" />
                  )}
                  <span>{activeModelDisplayName}</span>
                  <ChevronDown className="w-3 h-3 text-[#8C887E]" />
                </button>

                {modelDropdownOpen && (
                  <div className="absolute right-0 mt-1.5 w-56 bg-white border border-[#DDD9CF] rounded-xl shadow-xl py-1.5 z-50">
                    <div className="px-3 py-1 text-[10px] uppercase font-bold tracking-wider text-[#8C887E] flex items-center justify-between">
                      <span>Available Models</span>
                      {conversation && <span className="text-amber-700 font-mono text-[9px]">LOCKED</span>}
                    </div>
                    {models.length > 0 ? (
                      models.map((m) => (
                        <button
                          key={m.slug}
                          type="button"
                          onClick={() => {
                            if (conversation && conversation.model !== m.slug) {
                              setSwitchModelModalOpen({ open: true, targetModel: m.slug });
                              setModelDropdownOpen(false);
                            } else {
                              setSelectedModel(m.slug);
                              setModelDropdownOpen(false);
                            }
                          }}
                          className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between hover:bg-[#EAE5D9] transition-colors ${
                            activeModelSlug === m.slug ? "text-[#111310] font-bold" : "text-[#6E6B63]"
                          }`}
                        >
                          <span className="truncate">{m.display_name}</span>
                          {activeModelSlug === m.slug && <Check className="w-3 h-3 text-[#111310]" />}
                        </button>
                      ))
                    ) : (
                      <div className="px-3 py-1.5 text-xs text-[#8C887E]">
                        <span>No provider models available</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Empty conversation welcome state */}
            {messages.length === 0 && !isLoading && (
              <div className="py-8 text-center select-none space-y-5">
                <div className="w-12 h-12 rounded-2xl bg-[#EAE5D9] border border-[#DDD9CF] flex items-center justify-center mx-auto shadow-xs">
                  <Sparkles className="w-6 h-6 text-[#111310]" />
                </div>
                <div>
                  <h2 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-[#111310] mb-2">
                    Daftar Editorial Chat
                  </h2>
                  <p className="text-sm text-[#6E6B63] max-w-md mx-auto leading-relaxed">
                    Think deeply, plan systems, and explore ideas with your authorized ChatGPT plan in a calm, distraction-free environment.
                  </p>
                </div>

                {/* Disconnected prompt if not connected */}
                {!connection?.connected && (
                  <div className="max-w-md mx-auto p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-left">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-amber-900">ChatGPT Subscription Required</div>
                      <div className="text-[11px] text-amber-800">Connect via OAuth to chat with real models.</div>
                    </div>
                    <button
                      type="button"
                      onClick={handleConnectAuth}
                      className="px-3 py-1.5 rounded-lg bg-[#D2F832] text-[#111310] text-xs font-bold hover:bg-[#C2E822] shrink-0 shadow-xs"
                    >
                      Connect ChatGPT
                    </button>
                  </div>
                )}

                {/* Prompt inspiration cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl mx-auto text-left pt-2">
                  {[
                    "Explain database indexing with PostgreSQL examples",
                    "How to design an idempotent tool approval system",
                    "Compare SSE vs WebSockets for real-time telemetry",
                    "Architect a multi-worktree git isolation runtime",
                  ].map((prompt, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setInputText(prompt);
                        textareaRef.current?.focus();
                      }}
                      className="p-3.5 rounded-xl bg-white hover:bg-[#F9F7F1] border border-[#DDD9CF] hover:border-[#111310] text-xs text-[#111310] transition-all text-left flex items-start gap-2.5 shadow-xs group"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#111310] group-hover:scale-110 transition-transform shrink-0 mt-0.5" />
                      <span className="leading-snug font-sans">{prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Conversation Messages List */}
            {messages.map((msg) => {
              const isUser = msg.role === "USER";
              const formattedTime = new Date(msg.created_at).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              });

              return (
                <div
                  key={msg.id}
                  className={`flex gap-3.5 transition-opacity ${
                    msg.state === "STREAMING" ? "opacity-100" : "opacity-95"
                  }`}
                >
                  {/* Avatar */}
                  <div className="shrink-0 mt-1">
                    {isUser ? (
                      <img
                        src="/assets/avatars/user_avatar.png"
                        alt="You"
                        className="w-8 h-8 rounded-lg pixelated border border-[#DDD9CF] shadow-xs"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = "none";
                        }}
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-lg bg-[#D2F832] border border-[#111310] flex items-center justify-center text-[#111310] shadow-xs">
                        <Sparkles className="w-4 h-4 stroke-[2.5]" />
                      </div>
                    )}
                  </div>

                  {/* Message bubble / content */}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    {/* Header info */}
                    <div className="flex items-center gap-2 select-none">
                      <span className="text-xs font-bold text-[#111310]">
                        {isUser ? "You" : "Daftar"}
                      </span>
                      <span className="text-[10px] font-mono text-[#8C887E]">
                        {formattedTime}
                      </span>
                      {msg.state === "INTERRUPTED" && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-amber-100 text-amber-800 border border-amber-300">
                          Interrupted: {msg.error_code || "Slow Subscriber"}
                        </span>
                      )}
                      {msg.state === "FAILED" && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-rose-100 text-rose-800 border border-rose-300">
                          Failed: {msg.error_code}
                        </span>
                      )}
                      {msg.state === "CANCELLED" && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-[#EAE5D9] text-[#6E6B63] border border-[#DDD9CF]">
                          Cancelled
                        </span>
                      )}
                    </div>

                    {/* Body */}
                    {isUser ? (
                      <div className="p-4 rounded-2xl bg-[#EAE5D9] border border-[#DDD9CF] text-sm text-[#111310] leading-relaxed shadow-xs font-sans whitespace-pre-wrap">
                        {msg.content}
                      </div>
                    ) : (
                      <div className="text-sm text-[#111310] leading-relaxed">
                        {msg.content ? (
                          <MarkdownContent content={msg.content} theme="paper" />
                        ) : (
                          <div className="flex items-center gap-2 text-xs text-[#8C887E] italic py-2">
                            <span className="w-2 h-2 rounded-full bg-[#D2F832] animate-ping" />
                            <span>Thinking & crafting response...</span>
                          </div>
                        )}

                        {/* Streaming cursor */}
                        {msg.state === "STREAMING" && (
                          <span className="inline-block w-2 h-4 bg-[#D2F832] ml-1 animate-pulse align-middle" />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Bottom Composer matching Reference 01 */}
        <div className="p-4 border-t border-[#DDD9CF] bg-[#F5F1E8]">
          <form
            onSubmit={handleSendMessage}
            className="max-w-3xl mx-auto rounded-2xl bg-white border border-[#DDD9CF] shadow-md flex items-center p-2 pl-3 gap-2 focus-within:border-[#111310] transition-colors relative"
          >
            <button
              type="button"
              className="p-1.5 text-[#8C887E] hover:text-[#111310] transition-colors rounded-lg"
              title="Attach context or file"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask anything about databases, architecture, or your project..."
              className="flex-1 bg-transparent border-none text-sm text-[#111310] placeholder-[#8C887E] focus:outline-none font-sans px-1 resize-none max-h-32"
            />

            <div className="flex items-center gap-2 shrink-0">
              {/* Reconnecting stream notice */}
              {streamStatus === "reconnecting" && (
                <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-amber-700 font-mono animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  <span>Reconnecting stream...</span>
                </span>
              )}

              {/* Model indicator badge in composer */}
              <span className="hidden xs:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EAE5D9]/80 border border-[#DDD9CF] text-xs font-mono font-medium text-[#111310]">
                {conversation ? (
                  <Lock className="w-3 h-3 text-amber-700" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864]" />
                )}
                <span>{activeModelDisplayName}</span>
              </span>

              {/* Send or Stop Generation Button */}
              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleCancelGeneration}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-all shadow-xs active:scale-95"
                  title="Stop generation"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span className="hidden sm:inline">Stop</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!inputText.trim()}
                  className="w-8 h-8 rounded-lg bg-[#D2F832] hover:bg-[#C2E822] text-[#111310] flex items-center justify-center transition-all shadow-xs active:scale-95 disabled:opacity-40"
                  title="Send message"
                >
                  <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                </button>
              )}
            </div>
          </form>
        </div>
      </div>

      {/* Column 4: Right Contextual Drawer matching Reference 01 */}
      {showRightPanel && (
        <aside className="fixed inset-y-0 right-0 w-80 bg-white border-l border-[#DDD9CF] shadow-2xl z-40 flex flex-col justify-between p-5 space-y-4 overflow-y-auto select-none">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#DDD9CF]">
              <h3 className="font-serif text-sm font-bold text-[#111310]">Details & Account</h3>
              <button
                type="button"
                onClick={() => setShowRightPanel(false)}
                className="p-1 rounded-lg hover:bg-[#EAE5D9] text-[#8C887E] hover:text-[#111310] transition-colors"
                title="Close details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* Conversation Header & Details Card */}
            {conversation ? (
              <div className="rounded-xl bg-white border border-[#DDD9CF] p-4 shadow-xs">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#8C887E]">
                    Conversation
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRenameTitle(conversation.title);
                      setIsRenaming((prev) => !prev);
                    }}
                    className="text-[#8C887E] hover:text-[#111310] transition-colors p-1"
                    title="Rename conversation"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {isRenaming ? (
                  <div className="space-y-2 mb-2">
                    <input
                      type="text"
                      value={renameTitle}
                      onChange={(e) => setRenameTitle(e.target.value)}
                      className="w-full bg-[#F5F1E8] border border-[#DDD9CF] rounded-lg px-2.5 py-1 text-xs text-[#111310] focus:outline-none focus:border-[#111310]"
                    />
                    <div className="flex gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setIsRenaming(false)}
                        className="px-2 py-0.5 rounded text-[11px] text-[#6E6B63] hover:text-[#111310]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleRename}
                        className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-[#D2F832] text-[#111310]"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <h3 className="text-sm font-bold text-[#111310] mb-1.5 leading-snug font-serif">
                    {conversation.title}
                  </h3>
                )}

                <div className="text-[11px] font-mono text-[#8C887E] space-y-1">
                  <div>Messages: {messages.length}</div>
                  <div>
                    Created:{" "}
                    {new Date(conversation.created_at).toLocaleDateString([], {
                      month: "short",
                      day: "numeric",
                    })}
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-4 pt-3 border-t border-[#DDD9CF] space-y-1.5 text-xs font-sans">
                  <button
                    type="button"
                    onClick={handleExport}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#EAE5D9] text-[#6E6B63] hover:text-[#111310] transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Markdown</span>
                  </button>

                  <button
                    type="button"
                    disabled={isStreaming}
                    onClick={handleDeleteConversation}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-rose-100 text-rose-700 hover:text-rose-900 transition-colors disabled:opacity-30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Conversation</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-white border border-[#DDD9CF] p-4 text-xs text-[#8C887E] shadow-xs">
                <p>Select or create a conversation to view metadata and controls.</p>
              </div>
            )}

            {/* Connection Status Card */}
            <div className="rounded-xl bg-white border border-[#DDD9CF] p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C887E]">
                  Connection
                </span>
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      connection?.connected ? "bg-emerald-600 animate-pulse" : "bg-amber-600"
                    }`}
                  />
                  <span>{connection?.connected ? "Connected" : "Disconnected"}</span>
                </span>
              </div>

              {connection?.connected ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <img
                      src="/assets/avatars/user_avatar.png"
                      alt=""
                      className="w-7 h-7 rounded-lg pixelated border border-[#DDD9CF]"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = "none";
                      }}
                    />
                    <div className="truncate">
                      <div className="text-xs font-bold text-[#111310] truncate">
                        {connection.active_account?.display_name || "rupesh"}
                      </div>
                      <div className="text-[10px] text-[#8C887E]">ChatGPT Plan</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="w-full mt-2 py-1.5 rounded-lg border border-[#DDD9CF] hover:bg-[#EAE5D9] text-xs font-medium text-[#6E6B63] hover:text-[#111310] transition-colors"
                  >
                    Disconnect
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs text-[#6E6B63] leading-relaxed">
                    Connect your ChatGPT subscription via official OAuth PKCE. Never requires an API key.
                  </p>
                  <button
                    type="button"
                    onClick={handleConnectAuth}
                    className="w-full py-2 rounded-lg bg-[#D2F832] text-[#111310] text-xs font-bold hover:bg-[#C2E822] transition-all shadow-xs"
                  >
                    Connect ChatGPT
                  </button>
                </div>
              )}
            </div>

            {/* Subscription Allowance Notice */}
            <div className="rounded-xl bg-white border border-[#DDD9CF] p-4 text-xs space-y-1.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C887E]">
                  Remaining Allowance
                </span>
                <span className="font-mono text-xs font-bold text-[#111310]">Unavailable</span>
              </div>
              <p className="text-[11px] text-[#6E6B63] leading-relaxed">
                ChatGPT plan quotas are managed in your OpenAI account settings. Daftar never displays fabricated credit amounts.
              </p>
              <a
                href="https://chatgpt.com/#settings/usage"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline mt-1 font-medium"
              >
                <span>Check ChatGPT Settings</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* Quick New Conversation Card */}
          <button
            type="button"
            onClick={() => navigate("/app/chat")}
            className="w-full p-3 rounded-xl bg-white hover:bg-[#F9F7F1] border border-[#DDD9CF] text-left transition-colors flex items-center gap-3 shadow-xs group"
          >
            <div className="w-7 h-7 rounded-lg bg-[#EAE5D9] group-hover:bg-[#D2F832] group-hover:text-[#111310] text-[#111310] flex items-center justify-center transition-colors">
              <Plus className="w-4 h-4 stroke-[3]" />
            </div>
            <div>
              <div className="text-xs font-bold text-[#111310]">New conversation</div>
              <div className="text-[10px] text-[#8C887E]">Start fresh discussion</div>
            </div>
          </button>
        </aside>
      )}

      {/* Switch Model Modal */}
      {switchModelModalOpen?.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white border border-[#DDD9CF] rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-100 border border-amber-200 text-amber-800 shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[#111310] font-serif">Conversation Model Locked</h3>
                <p className="text-xs text-[#6E6B63] leading-relaxed">
                  Existing conversations use their fixed model (
                  <span className="font-mono text-[#111310] font-semibold">{conversation?.model || selectedModel}</span>
                  ). To use <span className="font-mono text-[#111310] font-semibold">{switchModelModalOpen.targetModel}</span>, start a new chat.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#DDD9CF]">
              <button
                type="button"
                onClick={() => setSwitchModelModalOpen(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[#DDD9CF] hover:bg-[#EAE5D9] text-xs font-semibold text-[#6E6B63] hover:text-[#111310] transition-colors"
              >
                Keep Current Model
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = switchModelModalOpen.targetModel;
                  setSwitchModelModalOpen(null);
                  setSelectedModel(target);
                  navigate("/app/chat");
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[#D2F832] hover:bg-[#C2E822] text-xs font-bold text-[#111310] transition-all shadow-xs active:scale-95"
              >
                Start New Chat
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
