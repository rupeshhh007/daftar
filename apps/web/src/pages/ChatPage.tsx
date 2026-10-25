import { StudioSelect } from "../components/StudioSelect";
import { SearchField } from "../components/SearchField";
import React, { useState, useEffect, useRef, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Bot,
  Trash2,
  Edit3,
  Download,
  AlertCircle,
  ExternalLink,
  Plus,
  Layers,
  Lock,
  PanelLeft,
  X,
  Copy,
} from "lucide-react";
import { runtimeApi, type ChatStreamEvent } from "../api/runtimeClient";
import { MarkdownContent } from "../components/MarkdownContent";
import { ChatStarterDesk } from "../components/ChatStarterDesk";
import { AiChatInput } from "../components/AiChatInput";
import { InlineConfirm } from "../components/InlineConfirm";
import { useToast } from "../context/ToastContext";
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
  const { addToast } = useToast();

  // State
  const [conversation, setConversation] =
    useState<ConversationDetailResponse | null>(null);
  const [conversationsList, setConversationsList] = useState<
    ConversationResponse[]
  >([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [messages, setMessages] = useState<ChatMessageResponse[]>([]);
  const [inputText, setInputText] = useState("");
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const [models, setModels] = useState<ModelChoice[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [connection, setConnection] = useState<ConnectionStatusResponse | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamStatus, setStreamStatus] = useState<
    "idle" | "streaming" | "reconnecting"
  >("idle");
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(
    null,
  );
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameTitle, setRenameTitle] = useState("");
  const modelPickerRef = useRef<HTMLButtonElement>(null);
  const [switchModelModalOpen, setSwitchModelModalOpen] = useState<{
    open: boolean;
    targetModel: string;
  } | null>(null);
  const [showRightPanel, setShowRightPanel] = useState(false);
  const [showLeftRail, setShowLeftRail] = useState(
    () => window.matchMedia("(min-width: 1100px)").matches,
  );

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const sseCleanupRef = useRef<(() => void) | null>(null);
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
        if (
          modelsRes.status === "fulfilled" &&
          active &&
          modelsRes.value.items.length > 0
        ) {
          setModels(modelsRes.value.items);
          setSelectedModel((prev) => prev || modelsRes.value.items[0].slug);
        }
        if (
          convListRes.status === "fulfilled" &&
          active &&
          convListRes.value.items
        ) {
          setConversationsList(convListRes.value.items);
        }
      } catch (err) {
        if (active) {
          setErrorBanner(
            (err as Error).message || "Failed to initialize runtime session",
          );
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
          const hasStreamingInServer = serverMsgs.some(
            (m) => m.id === activeStreamingId,
          );
          if (hasStreamingInServer) {
            return serverMsgs.map((sm) => {
              if (sm.id === activeStreamingId) {
                const inMem = prev.find((m) => m.id === activeStreamingId);
                return inMem
                  ? {
                      ...sm,
                      content: inMem.content || sm.content,
                      state: "STREAMING",
                    }
                  : sm;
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
      if (
        sseCleanupRef.current &&
        suppressNextLoadRef.current !== conversationId
      ) {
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
      },
    );

    sseCleanupRef.current = cleanup;
  };

  // Process SSE events: snapshot, delta, completed, failed, cancelled, interrupted
  const handleChatStreamEvent = (
    event: ChatStreamEvent,
    assistantMsgId: string,
  ) => {
    setMessages((prev) => {
      return prev.map((msg) => {
        if (msg.id !== assistantMsgId) return msg;

        if (event.type === "chat.snapshot") {
          return {
            ...msg,
            content:
              typeof event.content === "string" ? event.content : msg.content,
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
            content:
              typeof event.content === "string" ? event.content : msg.content,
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
        const titleSnippet =
          content.length > 32 ? content.slice(0, 32) + "..." : content;
        const newConv = await runtimeApi.createConversation(
          titleSnippet,
          selectedModel,
        );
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
            return {
              ...m,
              id: accepted.assistant_message_id,
              state: "STREAMING",
            };
          }
          return m;
        }),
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
        },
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
          m.id === streamingMessageId ? { ...m, state: "CANCELLED" } : m,
        ),
      );
    } catch {
      // handled
    }
  };

  // Rename conversation
  const handleRename = async () => {
    if (!conversation || !renameTitle.trim()) return;
    try {
      const updated = await runtimeApi.renameConversation(
        conversation.id,
        renameTitle.trim(),
      );
      setConversation((prev) =>
        prev ? { ...prev, title: updated.title } : prev,
      );
      setIsRenaming(false);
      refreshConversationsList();
    } catch (err) {
      setErrorBanner((err as Error).message || "Failed to rename");
    }
  };

  // Delete conversation
  const handleDeleteConversation = async (targetId?: string) => {
    const idToDelete = targetId || conversation?.id;
    if (!idToDelete) return;
    if (isStreaming && idToDelete === conversation?.id) {
      addToast("Cannot delete conversation while generating", {
        type: "error",
      });
      return;
    }

    try {
      await runtimeApi.deleteConversation(idToDelete);
      addToast("Conversation deleted", { type: "info" });
      refreshConversationsList();
      if (idToDelete === conversationId || idToDelete === conversation?.id) {
        navigate("/app/chat");
      }
    } catch (err) {
      setErrorBanner((err as Error).message || "Failed to delete conversation");
      addToast((err as Error).message || "Failed to delete conversation", {
        type: "error",
      });
    }
  };

  // OAuth connect
  const handleConnectAuth = async () => {
    try {
      await runtimeApi.startAuth();
      alert(
        "Opening ChatGPT authorization in system browser. Refresh this page once authorized.",
      );
    } catch (err) {
      setErrorBanner((err as Error).message || "Failed to start authorization");
    }
  };

  // OAuth disconnect
  const handleDisconnect = async () => {
    if (!connection?.active_account?.id) return;
    try {
      await runtimeApi.disconnectAuth(connection.active_account.id);
      setConnection((prev) =>
        prev ? { ...prev, connected: false, active_account: null } : prev,
      );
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
          `### ${m.role === "USER" ? "You" : "Daftar"} (${new Date(m.created_at).toLocaleTimeString()})\n\n${m.content}\n`,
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

  const activeModelSlug = conversation?.model || selectedModel;
  const activeModelDisplayName =
    models.find((m) => m.slug === activeModelSlug)?.display_name ||
    activeModelSlug ||
    (models.length > 0 ? models[0].display_name : "No model");

  // Group conversations dynamically by date
  const groupedConversations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = conversationsList.filter((c) =>
      query ? c.title.toLowerCase().includes(query) : true,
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
    if (todayItems.length > 0)
      groups.push({ label: "Today", items: todayItems });
    if (yesterdayItems.length > 0)
      groups.push({ label: "Yesterday", items: yesterdayItems });
    if (last7DaysItems.length > 0)
      groups.push({ label: "Last 7 days", items: last7DaysItems });
    if (olderItems.length > 0)
      groups.push({ label: "Previous", items: olderItems });

    return groups;
  }, [conversationsList, searchQuery]);

  return (
    <div className="chat-workspace flex-1 flex overflow-hidden bg-studio-paper text-studio-ink font-sans selection:bg-studio-yellow selection:text-studio-ink">
      {/* Column 2: Warm Paper Conversation Index Rail matching Reference 01 */}
      {showLeftRail && (
        <aside className="chat-history w-[240px] xl:w-[280px] bg-studio-paper border-r border-studio-line flex flex-col shrink-0 h-full select-none z-10 transition-all">
          {/* Header with Title and + Button */}
          <div className="p-4 pb-2 flex items-center justify-between">
            <h2 className="font-serif text-xl font-bold tracking-tight text-studio-ink">
              Conversations
            </h2>
            <button
              type="button"
              onClick={() => navigate("/app/chat")}
              className="w-7 h-7 rounded-lg hover:bg-studio-surface border border-transparent hover:border-studio-line flex items-center justify-center text-studio-ink transition-colors"
              title="New conversation"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>

          {/* Search Input */}
          <div className="px-4 py-2">
            <SearchField
              label="Search conversations"
              value={searchQuery}
              onChange={setSearchQuery}
            />
          </div>

          {/* Categorized Conversation List */}
          <div className="flex-1 overflow-y-auto px-3 py-2 space-y-4">
            {groupedConversations.length > 0 ? (
              groupedConversations.map((group) => (
                <div key={group.label} className="space-y-1">
                  <div className="px-2 py-1 text-[11px] font-mono font-medium text-studio-muted uppercase tracking-wider">
                    {group.label}
                  </div>
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const isSelected = conversationId === item.id;
                      const formattedTime = new Date(
                        item.created_at,
                      ).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      });

                      return (
                        <div
                          key={item.id}
                          className={`group relative rounded-xl transition-all ${
                            isSelected
                              ? "bg-studio-yellow text-studio-ink shadow-xs font-medium"
                              : "hover:bg-studio-surface text-studio-ink"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => navigate(`/app/chat/${item.id}`)}
                            className="w-full text-left p-2.5 block pr-7"
                          >
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <span className="text-xs font-semibold truncate text-studio-ink">
                                {item.title}
                              </span>
                              <span
                                className={`text-[10px] font-mono shrink-0 ${
                                  isSelected
                                    ? "text-studio-ink/80 font-bold"
                                    : "text-studio-muted"
                                }`}
                              >
                                {formattedTime}
                              </span>
                            </div>
                          </button>

                          {/* Hover action: Delete with InlineConfirm */}
                          <div className="absolute right-1.5 top-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <InlineConfirm
                              iconOnly
                              onConfirm={() =>
                                handleDeleteConversation(item.id)
                              }
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            ) : (
              <div className="py-8 px-2 text-center text-xs text-studio-muted font-mono space-y-2">
                <p>No conversations found.</p>
                <button
                  type="button"
                  onClick={() => navigate("/app/chat")}
                  className="text-xs text-studio-ink underline font-medium"
                >
                  Start a new chat
                </button>
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Column 3: The Thinking Room (Main Reading Canvas) matching Reference 01 */}
      <div className="flex-1 flex flex-col min-w-0 h-full bg-studio-paper relative overflow-hidden">
        {/* Top Editorial Header */}
        <header className="border-b border-studio-line flex items-center justify-between shrink-0 bg-studio-paper px-4 py-3 sm:px-6 select-none z-20">
          <div className="flex items-center gap-3 min-w-0">
            {/* Rail Toggle Button */}
            <button
              type="button"
              onClick={() => setShowLeftRail((prev) => !prev)}
              className="p-1.5 rounded-lg border border-studio-line hover:bg-studio-surface text-studio-muted hover:text-studio-ink transition-colors"
              title="Toggle conversations rail"
            >
              <PanelLeft className="w-4 h-4" />
            </button>

            <h1 className="font-serif text-lg sm:text-xl xl:text-2xl font-bold tracking-tight text-studio-ink flex items-center min-w-0">
              <span className="shrink-0">Chat</span>
              <span className="w-2 h-2 rounded-full bg-studio-yellow inline-block ml-2 shrink-0" />
              {conversation && (
                <span className="text-xs sm:text-sm font-mono font-normal text-studio-muted ml-2.5 truncate max-w-[140px] sm:max-w-[220px]">
                  <span>/ </span>
                  <span>{conversation.title}</span>
                </span>
              )}
            </h1>
          </div>

          {/* Right Side: Model Picker, Connection Indicator & Details Toggle */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Connection Indicator Pill */}
            <div
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-studio-line text-xs font-mono font-medium text-studio-ink shadow-xs"
              title={
                connection?.connected
                  ? "ChatGPT Plan Connected"
                  : "Not connected"
              }
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  connection?.connected ? "bg-[#2BB864]" : "bg-amber-500"
                }`}
              />
              <span className="hidden xl:inline">
                {connection?.connected ? "Connected" : "Local"}
              </span>
            </div>

            {/* Model Picker Pill */}
            <StudioSelect
              triggerRef={modelPickerRef}
              title={
                conversation
                  ? `Locked to ${conversation.model} for this conversation`
                  : "Select model for new chat"
              }
              aria-label={conversation ? "Conversation model" : "Chat model"}
              className="chat-model-picker"
              value={activeModelSlug || ""}
              onValueChange={(value) => {
                if (conversation && conversation.model !== value) {
                  setSwitchModelModalOpen({ open: true, targetModel: value });
                } else setSelectedModel(value);
              }}
            >
              {models.length ? (
                models.map((model) => (
                  <option key={model.slug} value={model.slug}>
                    {model.display_name}
                  </option>
                ))
              ) : (
                <option value="">No models available</option>
              )}
            </StudioSelect>

            {/* Conversation Details & Metadata Drawer Toggle */}
            <button
              type="button"
              onClick={() => setShowRightPanel((prev) => !prev)}
              className={`p-1.5 px-2.5 rounded-lg border text-xs transition-colors flex items-center gap-1.5 shadow-xs ${
                showRightPanel
                  ? "bg-studio-yellow border-studio-ink text-studio-ink font-medium"
                  : "bg-white border-studio-line text-studio-muted hover:text-studio-ink hover:border-studio-ink"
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
            {/* Empty conversation welcome state */}
            {messages.length === 0 && !isLoading && (
              <div className="chat-welcome text-center">
                <div className="space-y-2">
                  <h2 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-studio-ink">
                    New chat
                  </h2>
                </div>

                {/* Disconnected prompt if not connected */}
                {!connection?.connected && (
                  <div className="chat-connection-prompt max-w-md mx-auto p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-left">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-amber-900">
                        ChatGPT disconnected
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleConnectAuth}
                      className="px-3 py-1.5 rounded-lg bg-studio-yellow text-studio-ink text-xs font-bold hover:bg-studio-yellow shrink-0 shadow-xs"
                    >
                      Connect ChatGPT
                    </button>
                  </div>
                )}

                <ChatStarterDesk
                  onSelect={(prompt) => {
                    setInputText(prompt);
                    composerRef.current?.focus();
                  }}
                />
              </div>
            )}

            {/* Conversation Messages List */}
            {messages.map((msg) => {
              const isUser = msg.role === "USER";
              const formattedTime = new Date(msg.created_at).toLocaleTimeString(
                [],
                {
                  hour: "2-digit",
                  minute: "2-digit",
                },
              );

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
                        className="w-8 h-8 rounded-lg pixelated border border-studio-line shadow-xs"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display =
                            "none";
                        }}
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-lg bg-studio-yellow border border-studio-ink flex items-center justify-center text-studio-ink shadow-xs">
                        <Bot className="w-4 h-4 stroke-[2.2]" />
                      </div>
                    )}
                  </div>

                  {/* Message bubble / content */}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    {/* Header info */}
                    <div className="flex items-center gap-2 select-none">
                      <span className="text-xs font-bold text-studio-ink">
                        {isUser ? "You" : "Daftar"}
                      </span>
                      <span className="text-[10px] font-mono text-studio-muted">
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
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-studio-surface text-studio-muted border border-studio-line">
                          Cancelled
                        </span>
                      )}
                    </div>

                    {/* Body */}
                    {isUser ? (
                      <div className="p-4 rounded-2xl bg-studio-surface border border-studio-line text-sm text-studio-ink leading-relaxed shadow-xs font-sans whitespace-pre-wrap">
                        {msg.content}
                      </div>
                    ) : (
                      <div className="text-sm text-studio-ink leading-relaxed relative group/msg">
                        {msg.content ? (
                          <>
                            <MarkdownContent
                              content={msg.content}
                              theme="paper"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(msg.content);
                                addToast("Message copied to clipboard", {
                                  type: "copied",
                                });
                              }}
                              className="absolute -top-1 -right-1 opacity-0 group-hover/msg:opacity-100 transition-opacity p-1.5 rounded-md bg-[#DDD9CF]/80 hover:bg-[#DDD9CF] text-studio-ink text-xs font-mono flex items-center gap-1 shadow-xs cursor-pointer"
                              title="Copy response"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span className="text-[10px]">Copy</span>
                            </button>
                          </>
                        ) : (
                          <div className="flex items-center gap-2 text-xs text-studio-muted italic py-2">
                            <span className="w-2 h-2 rounded-full bg-studio-yellow animate-ping" />
                            <span>Responding…</span>
                          </div>
                        )}

                        {/* Streaming cursor */}
                        {msg.state === "STREAMING" && (
                          <span className="inline-block w-2 h-4 bg-studio-yellow ml-1 animate-pulse align-middle" />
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

        {/* Bottom Composer matching Reference 01 & Bencho AiChatInput */}
        <div className="p-4 border-t border-studio-line bg-studio-paper">
          <div className="max-w-3xl mx-auto">
            {streamStatus === "reconnecting" && (
              <div className="mb-2 flex items-center gap-1.5 text-xs text-amber-700 font-mono animate-pulse">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                <span>Reconnecting stream...</span>
              </div>
            )}
            <AiChatInput
              inputRef={composerRef}
              value={inputText}
              onChange={setInputText}
              onSubmit={handleSendMessage}
              onCancel={handleCancelGeneration}
              isStreaming={isStreaming}
              modelName={activeModelDisplayName}
              isModelLocked={Boolean(conversation)}
              onModelClick={() => {
                if (!conversation) {
                  modelPickerRef.current?.focus();
                  modelPickerRef.current?.click();
                } else {
                  addToast(
                    "Model locked for this conversation. Start a new chat to switch models.",
                    { type: "info" },
                  );
                }
              }}
            />
          </div>
        </div>
      </div>

      {/* Column 4: Right Contextual Drawer matching Reference 01 */}
      {showRightPanel && (
        <aside className="chat-details fixed inset-y-0 right-0 w-80 bg-white border-l border-studio-line shadow-2xl z-40 flex flex-col justify-between p-5 space-y-4 overflow-y-auto select-none">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-studio-line">
              <h3 className="font-serif text-sm font-bold text-studio-ink">
                Details
              </h3>
              <button
                type="button"
                onClick={() => setShowRightPanel(false)}
                className="p-1 rounded-lg hover:bg-studio-surface text-studio-muted hover:text-studio-ink transition-colors"
                title="Close details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* Conversation Header & Details Card */}
            {conversation ? (
              <div className="rounded-xl bg-white border border-studio-line p-4 shadow-xs">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-studio-muted">
                    Conversation
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRenameTitle(conversation.title);
                      setIsRenaming((prev) => !prev);
                    }}
                    className="text-studio-muted hover:text-studio-ink transition-colors p-1"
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
                      className="w-full bg-studio-paper border border-studio-line rounded-lg px-2.5 py-1 text-xs text-studio-ink focus:outline-none focus:border-studio-ink"
                    />
                    <div className="flex gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setIsRenaming(false)}
                        className="px-2 py-0.5 rounded text-[11px] text-studio-muted hover:text-studio-ink"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleRename}
                        className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-studio-yellow text-studio-ink"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <h3 className="text-sm font-bold text-studio-ink mb-1.5 leading-snug font-serif">
                    {conversation.title}
                  </h3>
                )}

                <div className="text-[11px] font-mono text-studio-muted space-y-1">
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
                <div className="mt-4 pt-3 border-t border-studio-line space-y-1.5 text-xs font-sans">
                  <button
                    type="button"
                    onClick={handleExport}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-studio-surface text-studio-muted hover:text-studio-ink transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Markdown</span>
                  </button>

                  <button
                    type="button"
                    disabled={isStreaming}
                    onClick={() => handleDeleteConversation()}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-rose-100 text-rose-700 hover:text-rose-900 transition-colors disabled:opacity-30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Conversation</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-white border border-studio-line p-4 text-xs text-studio-muted shadow-xs">
                <p>No conversation selected.</p>
              </div>
            )}

            {/* Connection Status Card */}
            <div className="rounded-xl bg-white border border-studio-line p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-studio-muted">
                  Connection
                </span>
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      connection?.connected
                        ? "bg-emerald-600 animate-pulse"
                        : "bg-amber-600"
                    }`}
                  />
                  <span>
                    {connection?.connected ? "Connected" : "Disconnected"}
                  </span>
                </span>
              </div>

              {connection?.connected ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <img
                      src="/assets/avatars/user_avatar.png"
                      alt=""
                      className="w-7 h-7 rounded-lg pixelated border border-studio-line"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display =
                          "none";
                      }}
                    />
                    <div className="truncate">
                      <div className="text-xs font-bold text-studio-ink truncate">
                        {connection.active_account?.display_name || "rupesh"}
                      </div>
                      <div className="text-[10px] text-studio-muted">
                        ChatGPT Plan
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="w-full mt-2 py-1.5 rounded-lg border border-studio-line hover:bg-studio-surface text-xs font-medium text-studio-muted hover:text-studio-ink transition-colors"
                  >
                    Disconnect
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs text-studio-muted leading-relaxed">
                    Connect your ChatGPT account.
                  </p>
                  <button
                    type="button"
                    onClick={handleConnectAuth}
                    className="w-full py-2 rounded-lg bg-studio-yellow text-studio-ink text-xs font-bold hover:bg-studio-yellow transition-all shadow-xs"
                  >
                    Connect ChatGPT
                  </button>
                </div>
              )}
            </div>

            {/* Subscription Allowance Notice */}
            <div className="rounded-xl bg-white border border-studio-line p-4 text-xs space-y-1.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-studio-muted">
                  Remaining Allowance
                </span>
                <span className="font-mono text-xs font-bold text-studio-ink">
                  Unavailable
                </span>
              </div>
              <p className="text-[11px] text-studio-muted leading-relaxed">
                View usage in your ChatGPT settings.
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
            className="w-full p-3 rounded-xl bg-white hover:bg-studio-paper border border-studio-line text-left transition-colors flex items-center gap-3 shadow-xs group"
          >
            <div className="w-7 h-7 rounded-lg bg-studio-surface group-hover:bg-studio-yellow group-hover:text-studio-ink text-studio-ink flex items-center justify-center transition-colors">
              <Plus className="w-4 h-4 stroke-[3]" />
            </div>
            <div>
              <div className="text-xs font-bold text-studio-ink">
                New conversation
              </div>
            </div>
          </button>
        </aside>
      )}

      {/* Switch Model Modal */}
      {switchModelModalOpen?.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white border border-studio-line rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-100 border border-amber-200 text-amber-800 shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-studio-ink font-serif">
                  Change model?
                </h3>
                <p className="text-xs text-studio-muted leading-relaxed">
                  Existing conversations use their fixed model (
                  <span className="font-mono text-studio-ink font-semibold">
                    {conversation?.model || selectedModel}
                  </span>
                  ). To use{" "}
                  <span className="font-mono text-studio-ink font-semibold">
                    {switchModelModalOpen.targetModel}
                  </span>
                  , start a new chat.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-studio-line">
              <button
                type="button"
                onClick={() => setSwitchModelModalOpen(null)}
                className="px-3.5 py-1.5 rounded-lg border border-studio-line hover:bg-studio-surface text-xs font-semibold text-studio-muted hover:text-studio-ink transition-colors"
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
                className="px-3.5 py-1.5 rounded-lg bg-studio-yellow hover:bg-studio-yellow text-xs font-bold text-studio-ink transition-all shadow-xs active:scale-95"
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
