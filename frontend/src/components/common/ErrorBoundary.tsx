import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { useT } from "../../i18n";

interface BoundaryProps {
  children: ReactNode;
  title: string;
  hint: string;
  retry: string;
}

interface BoundaryState {
  error: Error | null;
}

class Boundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ErrorBoundary]", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" className="rounded-lg border border-[var(--stat-del)] bg-[var(--bg-surface)] p-4 space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--stat-del)]">
          <AlertTriangle className="w-4 h-4" aria-hidden="true" />
          {this.props.title}
        </div>
        <p className="text-xs text-[var(--text-muted)]">{this.props.hint}</p>
        <pre className="text-2xs font-mono text-[var(--text-muted)] overflow-x-auto whitespace-pre-wrap">
          {error.message}
        </pre>
        <button
          type="button"
          onClick={() => this.setState({ error: null })}
          className="px-3 py-1 rounded-md border border-[var(--border-control)] text-xs font-medium hover:bg-[var(--bg-elevated)]"
        >
          {this.props.retry}
        </button>
      </div>
    );
  }
}

/**
 * Keeps one broken view (a null from a binding, a bad chart option) from
 * unmounting the whole dashboard: the sidebar, the header and the other views
 * keep working.
 */
export function ErrorBoundary({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <Boundary title={t("errorBoundaryTitle")} hint={t("errorBoundaryHint")} retry={t("errorBoundaryRetry")}>
      {children}
    </Boundary>
  );
}
