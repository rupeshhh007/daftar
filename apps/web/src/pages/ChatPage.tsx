import React, { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Send,
  Square,
  Sparkles,
  Bot,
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
} from "lucide-react";
import { runtimeApi, type ChatStreamEvent } from "../api/runtimeClient";
import { MarkdownContent } from "../components/MarkdownContent";
import type {
  ConversationDetailResponse,
  ChatMessageResponse,
  ModelChoice,
  ConnectionStatusResponse,
} from "../types";

export const ChatPage: React.FC = () => {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();

  // State
  const [conversation, setConversation] = useState<ConversationDetailResponse | null>(null);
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
  const [showRightPanel, setShowRightPanel] = useState(true);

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

  // Bootstrap session and fetch connection & models
  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        await runtimeApi.ensureSession();
        if (!active) return;

        const [connRes, modelsRes] = await Promise.allSettled([
          runtimeApi.getConnectionStatus(),
          runtimeApi.getModels(),
        ]);

        if (connRes.status === "fulfilled" && active) {
          setConnection(connRes.value);
        }
        if (modelsRes.status === "fulfilled" && active && modelsRes.value.items.length > 0) {
          setModels(modelsRes.value.items);
          setSelectedModel((prev) => prev || modelsRes.value.items[0].slug);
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

  return (
    <div className="flex-1 flex overflow-hidden bg-[#0b0d0f] text-[#edebe6] font-sans selection:bg-[#d2f832] selection:text-[#0b0d0f]">
      {/* Central Reading Room & Conversation Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full relative overflow-hidden">
        {/* Top Header Banner matching Reference 01 & 02 */}
        <header className="relative border-b border-[#1e2333] bg-[#0e1017] shrink-0 select-none overflow-hidden">
          {/* Subtle night studio background snippet */}
          <div className="absolute right-0 top-0 bottom-0 w-1/3 max-w-sm pointer-events-none opacity-20 hidden md:block">
            <img
              src="/assets/cozy_pixel_desk.png"
              alt=""
              className="w-full h-full object-cover pixelated"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0e1017] via-[#0e1017]/80 to-transparent" />
          </div>

          <div className="px-5 py-3.5 flex items-center justify-between relative z-10">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#141722] border border-[#23293d] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-[#d2f832]" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-bold font-sans tracking-tight text-white flex items-center gap-2">
                  <span>Chat</span>
                  {conversation && (
                    <span className="text-xs font-mono font-normal text-[#8d93a5] hidden sm:inline truncate max-w-[240px]">
                      / {conversation.title}
                    </span>
                  )}
                </h1>
                <p className="text-xs text-[#8d93a5] tracking-wide font-sans hidden xs:block">
                  Think. Plan. Explore. Together.
                </p>
              </div>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-2.5 shrink-0">
              {/* Model Picker Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setModelDropdownOpen((prev) => !prev)}
                  className="px-3 py-1.5 rounded-lg bg-[#141722] hover:bg-[#1c2132] border border-[#23293d] text-xs font-semibold text-[#edebe6] flex items-center gap-1.5 transition-colors"
                  title={conversation ? `Locked to ${conversation.model} for this conversation` : "Select model for new chat"}
                >
                  {conversation ? (
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Bot className="w-3.5 h-3.5 text-[#d2f832]" />
                  )}
                  <span>{activeModelDisplayName}</span>
                  <ChevronDown className="w-3 h-3 text-[#8d93a5]" />
                </button>

                {modelDropdownOpen && (
                  <div className="absolute right-0 mt-1.5 w-52 bg-[#141722] border border-[#2b334d] rounded-lg shadow-2xl py-1 z-50">
                    <div className="px-3 py-1 text-[10px] uppercase font-bold tracking-wider text-[#5a627a] flex items-center justify-between">
                      <span>Available Models</span>
                      {conversation && <span className="text-amber-400 font-mono text-[9px]">LOCKED</span>}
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
                          className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between hover:bg-[#1d2334] transition-colors ${
                            activeModelSlug === m.slug ? "text-[#d2f832] font-bold" : "text-[#edebe6]"
                          }`}
                        >
                          <span className="truncate">{m.display_name}</span>
                          {activeModelSlug === m.slug && <Check className="w-3 h-3 text-[#d2f832]" />}
                        </button>
                      ))
                    ) : (
                      <div className="px-3 py-1.5 text-xs text-[#5a627a]">
                        <span>No provider models available</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Connection Indicator */}
              <div
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#141722] border border-[#23293d] text-xs font-medium"
                title={connection?.connected ? "ChatGPT Plan Connected" : "Not connected"}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    connection?.connected ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
                  }`}
                />
                <span className="text-[11px] text-[#edebe6] hidden sm:inline">
                  {connection?.connected ? "Connected" : "Local"}
                </span>
              </div>

              {/* Right panel toggle */}
              <button
                type="button"
                onClick={() => setShowRightPanel((prev) => !prev)}
                className={`p-1.5 rounded-lg border text-xs transition-colors hidden lg:flex items-center gap-1 ${
                  showRightPanel
                    ? "bg-[#1c2234] border-[#2f3956] text-[#d2f832]"
                    : "bg-[#141722] border-[#23293d] text-[#8d93a5] hover:text-[#edebe6]"
                }`}
                title="Toggle conversation details"
              >
                <Layers className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Error Banner */}
        {errorBanner && (
          <div className="bg-rose-950/80 border-b border-rose-800/80 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between z-20">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-xs text-rose-300 hover:text-white underline ml-3"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Reading Room: Messages List */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 md:px-8 py-6">
          <div className="max-w-3xl mx-auto space-y-6">
            {/* Empty conversation welcome state */}
            {messages.length === 0 && !isLoading && (
              <div className="py-12 text-center select-none">
                <div className="w-12 h-12 rounded-2xl bg-[#141722] border border-[#23293d] flex items-center justify-center mx-auto mb-4 shadow-lg">
                  <Sparkles className="w-6 h-6 text-[#d2f832]" />
                </div>
                <h2 className="text-2xl font-bold font-sans text-white mb-2">
                  Daftar Editorial Chat
                </h2>
                <p className="text-sm text-[#8d93a5] max-w-md mx-auto leading-relaxed mb-8">
                  Think deeply, plan systems, and explore ideas with your authorized ChatGPT plan in a calm, distraction-free environment.
                </p>

                {/* Prompt inspiration cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl mx-auto text-left">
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
                      className="p-3.5 rounded-xl bg-[#12141c] hover:bg-[#171a26] border border-[#1e2333] hover:border-[#2f3956] text-xs text-[#edebe6] transition-all text-left flex items-start gap-2.5 group"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#d2f832] group-hover:scale-110 transition-transform shrink-0 mt-0.5" />
                      <span className="leading-snug">{prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Conversation Messages */}
            {messages.map((msg) => {
              const isUser = msg.role === "USER";
              const formattedTime = new Date(msg.created_at).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              });

              return (
                <div
                  key={msg.id}
                  className={`flex gap-3 sm:gap-4 transition-opacity ${
                    msg.state === "STREAMING" ? "opacity-100" : "opacity-95"
                  }`}
                >
                  {/* Avatar */}
                  <div className="shrink-0 pt-0.5">
                    {isUser ? (
                      <img
                        src="/assets/avatars/user_avatar.png"
                        alt="You"
                        className="w-8 h-8 rounded-lg pixelated border border-[#2a3045] shadow"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = "none";
                        }}
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-lg bg-[#141722] border border-[#283048] flex items-center justify-center text-[#d2f832] shadow">
                        <Sparkles className="w-4 h-4" />
                      </div>
                    )}
                  </div>

                  {/* Message bubble / content */}
                  <div className="flex-1 min-w-0">
                    {/* Header info */}
                    <div className="flex items-center gap-2 mb-1.5 select-none">
                      <span className="text-xs font-bold text-[#edebe6]">
                        {isUser ? "You" : "Daftar"}
                      </span>
                      <span className="text-[10px] font-mono text-[#5a627a]">
                        {formattedTime}
                      </span>
                      {msg.state === "INTERRUPTED" && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-amber-950/60 text-amber-300 border border-amber-800/40">
                          Interrupted: {msg.error_code || "Slow Subscriber"}
                        </span>
                      )}
                      {msg.state === "FAILED" && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-rose-950/60 text-rose-300 border border-rose-800/40">
                          Failed: {msg.error_code}
                        </span>
                      )}
                      {msg.state === "CANCELLED" && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-[#1e2333] text-[#8d93a5]">
                          Cancelled
                        </span>
                      )}
                    </div>

                    {/* Body */}
                    {isUser ? (
                      <div className="p-3.5 rounded-xl bg-[#141722] border border-[#202538] text-sm sm:text-[15px] leading-relaxed text-[#edebe6] whitespace-pre-wrap font-sans">
                        {msg.content}
                      </div>
                    ) : (
                      <div className="text-sm sm:text-[15px] text-[#edebe6] leading-relaxed">
                        {msg.content ? (
                          <MarkdownContent content={msg.content} />
                        ) : (
                          <div className="flex items-center gap-2 text-xs text-[#8d93a5] italic py-2">
                            <span className="w-2 h-2 rounded-full bg-[#d2f832] animate-ping" />
                            <span>Thinking & crafting response...</span>
                          </div>
                        )}

                        {/* Streaming cursor */}
                        {msg.state === "STREAMING" && (
                          <span className="inline-block w-2 h-4 bg-[#d2f832] ml-1 animate-pulse align-middle" />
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

        {/* Composer anchored at bottom matching Reference 01 & 02 */}
        <div className="p-4 border-t border-[#1e2333] bg-[#0c0e14]">
          <form
            onSubmit={handleSendMessage}
            className="max-w-3xl mx-auto rounded-2xl bg-[#141722] border border-[#252c40] shadow-2xl focus-within:border-[#d2f832]/60 transition-colors relative"
          >
            <textarea
              ref={textareaRef}
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask anything about databases, architecture, or your project..."
              className="w-full bg-transparent px-4 py-3 text-sm text-[#edebe6] placeholder-[#5a627a] resize-none focus:outline-none font-sans leading-relaxed"
            />

            {/* Composer toolbar */}
            <div className="flex items-center justify-between px-3.5 py-2 border-t border-[#1b2030] bg-[#11131c] rounded-b-2xl">
              <div className="flex items-center gap-2 text-xs text-[#5a627a]">
                {streamStatus === "reconnecting" ? (
                  <span className="flex items-center gap-1.5 text-xs text-amber-400 font-mono animate-pulse">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                    <span>Reconnecting stream...</span>
                  </span>
                ) : (
                  <span className="hidden sm:inline font-mono text-[11px]">
                    Enter to send, Shift+Enter for newline
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {/* Model pill in composer */}
                <span className="text-[11px] font-mono font-semibold px-2 py-1 rounded bg-[#181c28] text-[#8d93a5] border border-[#23293d] flex items-center gap-1">
                  {conversation && <Lock className="w-2.5 h-2.5 text-amber-400" />}
                  <span>{activeModelDisplayName}</span>
                </span>

                {/* Send / Stop Generation Button */}
                {isStreaming ? (
                  <button
                    type="button"
                    onClick={handleCancelGeneration}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-all shadow-md active:scale-95"
                    title="Stop generation"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!inputText.trim()}
                    className="p-2 rounded-lg bg-[#d2f832] hover:bg-[#c1e828] text-[#0b0d0f] transition-all disabled:opacity-40 disabled:hover:bg-[#d2f832] shadow-md active:scale-95"
                    title="Send message"
                  >
                    <Send className="w-4 h-4 stroke-[2.5]" />
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Right Contextual Area matching Reference 01 & 02 */}
      {showRightPanel && (
        <aside className="w-72 bg-[#0c0e14] border-l border-[#1e2333] hidden lg:flex flex-col justify-between shrink-0 p-4 space-y-4 overflow-y-auto select-none">
          <div className="space-y-4">
            {/* Conversation Header & Details Card */}
            {conversation ? (
              <div className="rounded-xl bg-[#12141c] border border-[#1e2333] p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#5a627a]">
                    Conversation
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRenameTitle(conversation.title);
                      setIsRenaming((prev) => !prev);
                    }}
                    className="text-[#8d93a5] hover:text-[#d2f832] transition-colors p-1"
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
                      className="w-full bg-[#181c28] border border-[#2a3045] rounded px-2.5 py-1 text-xs text-white focus:outline-none focus:border-[#d2f832]"
                    />
                    <div className="flex gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setIsRenaming(false)}
                        className="px-2 py-0.5 rounded text-[11px] text-[#8d93a5] hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleRename}
                        className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-[#d2f832] text-[#0b0d0f]"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <h3 className="text-sm font-bold text-[#edebe6] mb-1.5 leading-snug">
                    {conversation.title}
                  </h3>
                )}

                <div className="text-[11px] font-mono text-[#5a627a] space-y-1">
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
                <div className="mt-4 pt-3 border-t border-[#1e2333] space-y-1.5 text-xs">
                  <button
                    type="button"
                    onClick={handleExport}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-[#181c28] text-[#8d93a5] hover:text-[#edebe6] transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Markdown</span>
                  </button>

                  <button
                    type="button"
                    disabled={isStreaming}
                    onClick={handleDeleteConversation}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-rose-950/40 text-rose-400/80 hover:text-rose-300 transition-colors disabled:opacity-30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Conversation</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-[#12141c] border border-[#1e2333] p-4 text-xs text-[#8d93a5]">
                <p>Select or create a conversation to view metadata and controls.</p>
              </div>
            )}

            {/* Connection Status Card matching Reference 02 */}
            <div className="rounded-xl bg-[#12141c] border border-[#1e2333] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#5a627a]">
                  Connection
                </span>
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>{connection?.connected ? "Connected" : "Disconnected"}</span>
                </span>
              </div>

              {connection?.connected ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <img
                      src="/assets/avatars/user_avatar.png"
                      alt=""
                      className="w-7 h-7 rounded-lg pixelated border border-[#2a3045]"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = "none";
                      }}
                    />
                    <div className="truncate">
                      <div className="text-xs font-bold text-[#edebe6] truncate">
                        {connection.active_account?.display_name || "rupesh"}
                      </div>
                      <div className="text-[10px] text-[#8d93a5]">ChatGPT Plan</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="w-full mt-2 py-1.5 rounded-lg border border-[#2b334d] hover:bg-[#181c28] text-xs font-medium text-[#8d93a5] hover:text-white transition-colors"
                  >
                    Disconnect
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs text-[#8d93a5] leading-relaxed">
                    Connect your ChatGPT subscription via official OAuth PKCE. Never requires an API key.
                  </p>
                  <button
                    type="button"
                    onClick={handleConnectAuth}
                    className="w-full py-2 rounded-lg bg-[#d2f832] text-[#0b0d0f] text-xs font-bold hover:bg-[#c1e828] transition-all shadow-sm"
                  >
                    Connect ChatGPT
                  </button>
                </div>
              )}
            </div>

            {/* Subscription Allowance Notice */}
            <div className="rounded-xl bg-[#12141c] border border-[#1e2333] p-4 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#5a627a]">
                  Remaining Allowance
                </span>
                <span className="font-mono text-xs font-bold text-[#edebe6]">Unavailable</span>
              </div>
              <p className="text-[11px] text-[#5a627a] leading-relaxed">
                ChatGPT plan quotas are managed in your OpenAI account settings. Daftar never displays fabricated credit amounts.
              </p>
              <a
                href="https://chatgpt.com/#settings/usage"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-[#d2f832] hover:underline mt-1"
              >
                <span>Check ChatGPT Settings</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* Quick New Conversation Card matching Reference 01 */}
          <button
            type="button"
            onClick={() => navigate("/app/chat")}
            className="w-full p-3 rounded-xl bg-[#141722] hover:bg-[#1a1f30] border border-[#22283d] text-left transition-colors flex items-center gap-3 group"
          >
            <div className="w-7 h-7 rounded-lg bg-[#1e2436] group-hover:bg-[#d2f832] group-hover:text-[#0b0d0f] text-[#d2f832] flex items-center justify-center transition-colors">
              <Plus className="w-4 h-4 stroke-[3]" />
            </div>
            <div>
              <div className="text-xs font-bold text-[#edebe6]">New conversation</div>
              <div className="text-[10px] text-[#5a627a]">Start fresh discussion</div>
            </div>
          </button>
        </aside>
      )}

      {/* Switch Model Modal */}
      {switchModelModalOpen?.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-md bg-[#12141c] border border-[#2b334d] rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[#edebe6]">Conversation Model Locked</h3>
                <p className="text-xs text-[#8d93a5] leading-relaxed">
                  Existing conversations use their fixed model (
                  <span className="font-mono text-[#d2f832] font-semibold">{conversation?.model || selectedModel}</span>
                  ). To use <span className="font-mono text-[#edebe6] font-semibold">{switchModelModalOpen.targetModel}</span>, start a new chat.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#1e2333]">
              <button
                type="button"
                onClick={() => setSwitchModelModalOpen(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[#2b334d] hover:bg-[#1c2234] text-xs font-semibold text-[#8d93a5] hover:text-[#edebe6] transition-colors"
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
                className="px-3.5 py-1.5 rounded-lg bg-[#d2f832] hover:bg-[#c1e828] text-xs font-bold text-[#0b0d0f] transition-all shadow-md active:scale-95"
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
