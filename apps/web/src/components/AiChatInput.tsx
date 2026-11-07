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
  inputRef?: React.RefObject<HTMLTextAreaElement>;
  maxLength?: number;
}

export const AiChatInput: React.FC<AiChatInputProps> = ({
  value,
  onChange,
  onSubmit,
  onCancel,
  isStreaming = false,
  disabled = false,
  placeholder = "Message Daftar…",
  modelName,
  isModelLocked = false,
  onModelClick,
  className = "",
  inputRef,
  maxLength,
}) => {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = inputRef ?? internalRef;
  const [isFocused, setIsFocused] = useState(false);

  // Auto-resize textarea to fit content smoothly up to max-h-48 (192px)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, 192);
    el.style.height = `${Math.max(nextHeight, isFocused || value ? 56 : 28)}px`;
  }, [value, isFocused, textareaRef]);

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
      className={`studio-composer relative w-full rounded-2xl bg-white border transition-all duration-200 shadow-md ${
        isFocused
          ? "border-studio-ink ring-1 ring-studio-ink/10 shadow-lg"
          : "border-studio-line hover:border-studio-line"
      } ${className}`}
    >
      <div
        className={`p-3 transition-all duration-200 ${isExpanded ? "pb-2" : "pb-2.5"}`}
      >
        {/* Main Textarea */}
        <textarea
          ref={textareaRef}
          value={value}
          maxLength={maxLength}
          disabled={disabled || isStreaming}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={1}
          aria-label="Chat prompt input"
          className="w-full resize-none bg-transparent text-sm text-studio-ink placeholder-studio-muted focus:outline-hidden font-sans leading-relaxed min-h-[28px] max-h-48 overflow-y-auto"
        />

        {/* Bottom Toolbar Row */}
        <div className="flex items-center justify-between pt-1 mt-1 border-t border-studio-line">
          {/* Left: Model Pill or Shortcut Hint */}
          <div className="flex items-center gap-2">
            {modelName && (
              <button
                type="button"
                onClick={onModelClick}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-mono text-studio-muted hover:text-studio-ink hover:bg-studio-paper transition-colors"
                title={
                  isModelLocked
                    ? `Locked to ${modelName} for this conversation`
                    : "Change model"
                }
              >
                {isModelLocked ? (
                  <Lock className="w-3 h-3 text-amber-700" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864]" />
                )}
                <span>{modelName}</span>
              </button>
            )}
          </div>

          {/* Right: Send or Stop Button */}
          <div className="flex items-center gap-2">
            {isStreaming ? (
              <button
                type="button"
                onClick={onCancel}
                aria-label="Stop generation"
                className="w-8 h-8 rounded-xl bg-studio-paper hover:bg-studio-paper text-studio-blue flex items-center justify-center transition-all shadow-xs active:scale-95"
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
                    ? "bg-studio-yellow hover:bg-studio-yellow text-studio-ink active:scale-95 cursor-pointer shadow-sm"
                    : "bg-studio-surface text-studio-muted cursor-not-allowed opacity-60"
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
