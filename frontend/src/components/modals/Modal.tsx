import { useEffect, useRef, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Required: an unlabelled dialog is announced as "Dialog". */
  title: string;
  /** Width of the panel — the dialog boundary must match the panel, not the viewport. */
  panelClassName?: string;
  overlayClassName?: string;
  align?: "center" | "top";
  /** High-frequency surfaces (the ⌘K switcher) open instantly: 0ms, per the motion matrix. */
  instant?: boolean;
  testId?: string;
}

/**
 * Dialog.Content is the panel itself, not a full-screen wrapper: a dialog role
 * around the whole viewport hides the panel boundary from assistive tech.
 * The panel keeps its own max-width here, so the ARIA box and the visible box
 * are the same rectangle.
 */
export function Modal({
  open,
  onClose,
  children,
  title,
  panelClassName = "max-w-lg",
  overlayClassName = "bg-black/60",
  align = "center",
  instant = false,
  testId,
}: ModalProps) {
  /* Radix restores focus to a Dialog.Trigger; these modals are opened from
     state, so the element that had focus before opening is remembered here. */
  const restoreRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      const active = document.activeElement;
      restoreRef.current = active instanceof HTMLElement ? active : null;
    }
  }, [open]);

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={`dialog-overlay fixed inset-0 z-40 ${overlayClassName}`} />
        <div
          className={`fixed inset-0 z-50 flex justify-center p-4 pointer-events-none ${align === "top" ? "items-start pt-[15vh]" : "items-center"}`}
        >
          <Dialog.Content
            data-testid={testId}
            aria-modal="true"
            aria-describedby={undefined}
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              restoreRef.current?.focus?.();
            }}
            className={`${instant ? "" : "dialog-panel "}pointer-events-auto w-full ${panelClassName} overscroll-contain`}
          >
            <Dialog.Title className="sr-only">{title}</Dialog.Title>
            {children}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
