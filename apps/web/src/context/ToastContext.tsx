import React, { createContext, useContext, useState, useCallback, useRef } from "react";

export type ToastType = "success" | "error" | "info" | "copied";

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  type: ToastType;
  timestamp: number;
}

interface ToastContextValue {
  toasts: ToastItem[];
  addToast: (title: string, options?: { description?: string; type?: ToastType; duration?: number }) => void;
  removeToast: (id: string) => void;
  clearToasts: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const recentToastsRef = useRef<Map<string, number>>(new Map());

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (title: string, options?: { description?: string; type?: ToastType; duration?: number }) => {
      const type = options?.type || "info";
      const key = `${type}:${title}:${options?.description || ""}`;
      const now = Date.now();

      // Deduplicate identical messages arriving within 2 seconds
      const lastSeen = recentToastsRef.current.get(key);
      if (lastSeen && now - lastSeen < 2000) {
        return;
      }
      recentToastsRef.current.set(key, now);

      const id = `${now}-${Math.random().toString(36).slice(2, 7)}`;
      const newToast: ToastItem = {
        id,
        title,
        description: options?.description,
        type,
        timestamp: now,
      };

      // Keep max 3 toasts
      setToasts((prev) => [...prev.slice(-2), newToast]);

      const duration = options?.duration || (type === "error" ? 6000 : 3500);
      setTimeout(() => {
        removeToast(id);
      }, duration);
    },
    [removeToast]
  );

  const clearToasts = useCallback(() => {
    setToasts([]);
  }, []);

  return (
    <ToastContext.Provider value={{ toasts, addToast, removeToast, clearToasts }}>
      {children}
    </ToastContext.Provider>
  );
};

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    // Return safe fallback so components can use it even outside provider in isolated tests
    return {
      toasts: [],
      addToast: () => {},
      removeToast: () => {},
      clearToasts: () => {},
    };
  }
  return ctx;
}
