import React, { useState, useEffect, useRef, useCallback } from "react";

export interface ResizablePanelsProps {
  leftPanel?: React.ReactNode;
  showLeft?: boolean;
  centerPanel: React.ReactNode;
  rightPanel?: React.ReactNode;
  showRight?: boolean;
  defaultLeftWidth?: number;
  minLeftWidth?: number;
  maxLeftWidth?: number;
  defaultRightWidth?: number;
  minRightWidth?: number;
  maxRightWidth?: number;
  storageKey?: string;
  className?: string;
}

export const ResizablePanels: React.FC<ResizablePanelsProps> = ({
  leftPanel,
  showLeft = true,
  centerPanel,
  rightPanel,
  showRight = true,
  defaultLeftWidth = 280,
  minLeftWidth = 200,
  maxLeftWidth = 420,
  defaultRightWidth = 340,
  minRightWidth = 260,
  maxRightWidth = 480,
  storageKey = "daftar_build_panels",
  className = "",
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  // Load persisted widths if present
  const [leftWidth, setLeftWidth] = useState(() => {
    try {
      const saved = localStorage.getItem(`${storageKey}_left`);
      if (saved) return Math.min(Math.max(parseInt(saved, 10), minLeftWidth), maxLeftWidth);
    } catch {}
    return defaultLeftWidth;
  });

  const [rightWidth, setRightWidth] = useState(() => {
    try {
      const saved = localStorage.getItem(`${storageKey}_right`);
      if (saved) return Math.min(Math.max(parseInt(saved, 10), minRightWidth), maxRightWidth);
    } catch {}
    return defaultRightWidth;
  });

  const [isDraggingLeft, setIsDraggingLeft] = useState(false);
  const [isDraggingRight, setIsDraggingRight] = useState(false);

  // Save to local storage on change
  useEffect(() => {
    try {
      localStorage.setItem(`${storageKey}_left`, String(leftWidth));
    } catch {}
  }, [leftWidth, storageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(`${storageKey}_right`, String(rightWidth));
    } catch {}
  }, [rightWidth, storageKey]);

  // Handle left resize
  const handleLeftPointerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    setIsDraggingLeft(true);
    const startX = e.clientX;
    const initialWidth = leftWidth;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const newWidth = Math.min(Math.max(initialWidth + deltaX, minLeftWidth), maxLeftWidth);
      setLeftWidth(newWidth);
    };

    const handlePointerUp = () => {
      setIsDraggingLeft(false);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
  }, [leftWidth, minLeftWidth, maxLeftWidth]);

  // Handle right resize
  const handleRightPointerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    setIsDraggingRight(true);
    const startX = e.clientX;
    const initialWidth = rightWidth;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const deltaX = startX - moveEvent.clientX;
      const newWidth = Math.min(Math.max(initialWidth + deltaX, minRightWidth), maxRightWidth);
      setRightWidth(newWidth);
    };

    const handlePointerUp = () => {
      setIsDraggingRight(false);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
  }, [rightWidth, minRightWidth, maxRightWidth]);

  return (
    <div
      ref={containerRef}
      className={`flex h-full w-full overflow-hidden select-none ${
        isDraggingLeft || isDraggingRight ? "cursor-col-resize pointer-events-auto" : ""
      } ${className}`}
    >
      {/* Left Panel */}
      {showLeft && leftPanel && (
        <>
          <div
            style={{ width: `${leftWidth}px` }}
            className="shrink-0 h-full overflow-hidden flex flex-col"
          >
            {leftPanel}
          </div>

          {/* Left Resize Divider */}
          <div
            role="separator"
            tabIndex={0}
            aria-label="Resize left panel"
            onPointerDown={handleLeftPointerDown}
            onDoubleClick={() => setLeftWidth(defaultLeftWidth)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                setLeftWidth((w) => Math.max(w - 15, minLeftWidth));
              } else if (e.key === "ArrowRight") {
                setLeftWidth((w) => Math.min(w + 15, maxLeftWidth));
              }
            }}
            className={`group relative w-2 shrink-0 cursor-col-resize flex items-center justify-center transition-colors focus:outline-hidden ${
              isDraggingLeft ? "bg-studio-yellow/20" : "hover:bg-studio-surface"
            }`}
            title="Drag to resize, double-click to reset"
          >
            <div
              className={`w-[1px] h-full transition-colors ${
                isDraggingLeft
                  ? "bg-studio-yellow"
                  : "bg-studio-surface group-hover:bg-studio-yellow/70"
              }`}
            />
          </div>
        </>
      )}

      {/* Central Panel - Always dominant */}
      <div className="flex-1 min-w-[320px] h-full overflow-hidden flex flex-col">
        {centerPanel}
      </div>

      {/* Right Panel */}
      {showRight && rightPanel && (
        <>
          {/* Right Resize Divider */}
          <div
            role="separator"
            tabIndex={0}
            aria-label="Resize right panel"
            onPointerDown={handleRightPointerDown}
            onDoubleClick={() => setRightWidth(defaultRightWidth)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                setRightWidth((w) => Math.min(w + 15, maxRightWidth));
              } else if (e.key === "ArrowRight") {
                setRightWidth((w) => Math.max(w - 15, minRightWidth));
              }
            }}
            className={`group relative w-2 shrink-0 cursor-col-resize flex items-center justify-center transition-colors focus:outline-hidden ${
              isDraggingRight ? "bg-studio-yellow/20" : "hover:bg-studio-surface"
            }`}
            title="Drag to resize, double-click to reset"
          >
            <div
              className={`w-[1px] h-full transition-colors ${
                isDraggingRight
                  ? "bg-studio-yellow"
                  : "bg-studio-surface group-hover:bg-studio-yellow/70"
              }`}
            />
          </div>

          <div
            style={{ width: `${rightWidth}px` }}
            className="shrink-0 h-full overflow-hidden flex flex-col"
          >
            {rightPanel}
          </div>
        </>
      )}
    </div>
  );
};
