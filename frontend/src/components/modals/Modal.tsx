import type { ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  title?: string;
  overlayClassName?: string;
  align?: "center" | "top";
  testId?: string;
}

/**
 * Dialog.Content is the panel itself, not a full-screen wrapper: a dialog role
 * around the whole viewport hides the panel boundary from assistive tech and
 * makes outside-click detection depend on a click handler instead of Radix's
 * own pointer-down-outside logic.
 */
export function Modal({ open, onClose, children, title = "Dialog", overlayClassName = "bg-black/60", align = "center", testId }: ModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={`dialog-overlay fixed inset-0 z-50 ${overlayClassName}`} />
        <div
          className={`fixed inset-0 z-50 flex justify-center p-4 pointer-events-none ${align ==="top" ?"items-start pt-[15vh]" :"items-center"}`}
        >
          <Dialog.Content
            data-testid={testId}
            aria-modal="true"
            aria-describedby={undefined}
            aria-label={title}
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
            className="dialog-panel pointer-events-auto w-full flex justify-center overscroll-contain"
          >
            <Dialog.Title className="sr-only">{title}</Dialog.Title>
            {children}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
