import { AlertTriangle } from "lucide-react";
import { useT } from "../../i18n";

/*
  The "error" state at panel scale. It exists because an empty state and a
  failure used to look the same: a dead backend rendered "Add a local Git
  folder…" as if the user had no repositories.
*/
export function PanelError({ message, onRetry }: { message?: string; onRetry: () => void }) {
  const t = useT();
  return (
    <div
      role="alert"
      className="border border-[var(--stat-del)]/60 bg-[var(--bg-surface)] p-6 flex flex-col items-center justify-center text-center gap-2"
    >
      <AlertTriangle className="w-5 h-5 text-[var(--stat-del)]" aria-hidden="true" />
      <h2 className="text-xs font-semibold text-[var(--text-primary)]">{t("loadFailedTitle")}</h2>
      <p className="text-xs text-[var(--text-muted)] max-w-[60ch]">{t("loadFailedHint")}</p>
      {message && (
        <pre className="text-2xs font-mono text-[var(--text-muted)] whitespace-pre-wrap break-words max-w-[70ch]">
          {message}
        </pre>
      )}
      <button
        type="button"
        onClick={onRetry}
        className="min-h-8 px-3 text-xs rounded-md mt-1 bg-[var(--accent-solid)] hover:bg-[var(--accent-solid-hover)] text-[var(--accent-fg)] font-medium cursor-pointer"
      >
        {t("retryAction")}
      </button>
    </div>
  );
}
