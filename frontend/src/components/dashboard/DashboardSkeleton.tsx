/*
  First-paint skeleton. Mirrors the real layout — hairline panels and ledger
  rows — so the page does not jump when data lands.
*/
export function DashboardSkeleton() {
  return (
    <div data-testid="dashboard-skeleton" aria-busy="true" className="space-y-px animate-pulse">
      <div className="border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-3">
        <div className="h-4 w-40 rounded-sm bg-[var(--bg-elevated)]" />
        <div className="h-3 w-64 rounded-sm bg-[var(--bg-elevated)]" />
        <div className="h-[220px] rounded-sm bg-[var(--bg-elevated)]" />
      </div>
      <div className="border border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="flex items-center gap-3 px-3 py-2 border-b border-[var(--border-default)]">
          <div className="h-3 w-12 rounded-sm bg-[var(--bg-elevated)]" />
          <div className="h-3 w-32 rounded-sm bg-[var(--bg-elevated)]" />
          <div className="h-3 w-16 rounded-sm bg-[var(--bg-elevated)] ml-auto" />
        </div>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-3 px-3 py-3 border-b border-[var(--border-default)] last:border-b-0">
            <div className="w-7 h-7 rounded-full bg-[var(--bg-elevated)] shrink-0" />
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="h-3 w-32 rounded-sm bg-[var(--bg-elevated)]" />
              <div className="h-2 w-48 rounded-sm bg-[var(--bg-elevated)]" />
            </div>
            <div className="h-3 w-10 rounded-sm bg-[var(--bg-elevated)]" />
            <div className="h-6 w-[120px] rounded-sm bg-[var(--bg-elevated)]" />
          </div>
        ))}
      </div>
    </div>
  );
}
