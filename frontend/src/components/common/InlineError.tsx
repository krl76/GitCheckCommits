import { AlertCircle } from "lucide-react";
import type React from "react";

interface Props {
  id?: string;
  children: React.ReactNode;
  className?: string;
}

/*
  The "error" state of the primitive spec (§5.6): an inline message that is
  announced when it appears (role=alert) and that can be referenced from the
  control with aria-describedby. The caller pairs it with aria-invalid.
*/
export function InlineError({ id, children, className }: Props) {
  return (
    <p
      id={id}
      role="alert"
      className={`flex items-start gap-2 text-2xs text-[var(--stat-del)] break-words ${className ?? ""}`}
    >
      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}
