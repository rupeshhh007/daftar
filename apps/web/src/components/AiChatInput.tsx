import React, { useRef, useEffect, useState } from "react";
import { ArrowUp, Square, Lock } from "lucide-react";

export interface AiChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  isStreaming?: boolean;
  disabled?: boolean;
  placeholder?: string;
  modelName?: string;
  isModelLocked?: boolean;
  onModelClick?: () => void;
  className?: string;
}

export const AiChatInput: React.FC<AiChatInputProps> = ({
  value,
  onChange,
  onSubmit,
  onCancel,
  isStreaming = false,
  disabled = false,
  placeholder = "Ask anything about databases, architecture, or your project...",
  modelName,
  isModelLocked = false,
  onModelClick,
  className = "",
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isFocused, setIsFocused] = useState(false);

  // Auto-resize textarea to fit content smoothly up to max-h-48 (192px)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, 192);
    el.style.height = `${Math.max(nextHeight, isFocused || value ? 56 : 28)}px`;
  }, [value, isFocused]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && value.trim() && !disabled) {
        onSubmit();
      }
    }
  };

  const isExpanded = isFocused || value.length > 0;

  return (
    <div
      className={`relative w-full rounded-2xl bg-white border transition-all duration-200 shadow-md ${
        isFocused
          ? "border-[#111310] ring-1 ring-[#111310]/10 shadow-lg"
          : "border-[#DDD9CF] hover:border-[#BFB9AB]"
      } ${className}`}
    >
      <div className={`p-3 transition-all duration-200 ${isExpanded ? "pb-2" : "pb-2.5"}`}>
        {/* Main Textarea */}
        <textarea
          ref={textareaRef}
          value={value}
          disabled={disabled || isStreaming}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={1}
          aria-label="Chat prompt input"
          className="w-full resize-none bg-transparent text-sm text-[#111310] placeholder-[#8C887E] focus:outline-hidden font-sans leading-relaxed min-h-[28px] max-h-48 overflow-y-auto"
        />

        {/* Bottom Toolbar Row */}
        <div className="flex items-center justify-between pt-1 mt-1 border-t border-[#F0ECE1]">
          {/* Left: Model Pill or Shortcut Hint */}
          <div className="flex items-center gap-2">
            {modelName && (
              <button
                type="button"
                onClick={onModelClick}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-mono text-[#6E6B63] hover:text-[#111310] hover:bg-[#F5F1E8] transition-colors"
                title={isModelLocked ? `Locked to ${modelName} for this conversation` : "Change model"}
              >
                {isModelLocked ? (
                  <Lock className="w-3 h-3 text-amber-700" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864]" />
                )}
                <span>{modelName}</span>
              </button>
            )}
            <span className="hidden sm:inline text-[11px] font-mono text-[#8C887E]">
              Shift+Enter for newline
            </span>
          </div>

          {/* Right: Send or Stop Button */}
          <div className="flex items-center gap-2">
            {isStreaming ? (
              <button
                type="button"
                onClick={onCancel}
                aria-label="Stop generation"
                className="w-8 h-8 rounded-xl bg-[#111310] hover:bg-black text-[#D2F832] flex items-center justify-center transition-all shadow-xs active:scale-95"
                title="Stop generation"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSubmit}
                disabled={!value.trim() || disabled}
                aria-label="Send message"
                className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all shadow-xs ${
                  value.trim() && !disabled
                    ? "bg-[#D2F832] hover:bg-[#C1E828] text-[#111310] active:scale-95 cursor-pointer shadow-sm"
                    : "bg-[#EAE5D9] text-[#8C887E] cursor-not-allowed opacity-60"
                }`}
                title="Send message"
              >
                <ArrowUp className="w-4 h-4 stroke-[2.8]" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
