import { useEffect, useRef, type ReactNode } from "react";

interface StudioDialogProps {
  label: string;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
}

/** Native modal semantics provide focus containment and make the rest of the app inert. */
export function StudioDialog({
  label,
  onClose,
  busy = false,
  children,
}: StudioDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = dialog.current;
    element?.showModal();
    element
      ?.querySelector<HTMLElement>(
        "input:not(:disabled), textarea:not(:disabled), button:not(:disabled)",
      )
      ?.focus();
    return () => {
      element?.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      aria-busy={busy || undefined}
      className="studio-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      {children}
    </dialog>
  );
}
