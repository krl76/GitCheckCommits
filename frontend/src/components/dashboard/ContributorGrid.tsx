import { useEffect, useState, memo } from "react";
import { Search } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { isCommitsOnlySelection, useAppStore } from "../../store/useAppStore";
import { useT } from "../../i18n";
import { LEDGER_GRID } from "../../utils/featureFlags";
import { ContributorCard } from "./ContributorCard";
import { LedgerTable } from "./LedgerTable";

const PAGE_SIZE = 30;

export const ContributorGrid = memo(function ContributorGrid({
  onOpenAliases,
  // P1-2: the ledger is opt-in; the card grid stays the default until the
  // redesign is signed off. The prop exists so tests can exercise both modes.
  enableLedger = LEDGER_GRID,
}: {
  onOpenAliases: () => void;
  enableLedger?: boolean;
}) {
  const t = useT();
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const {
    dashboard,
    metric,
    avatarsOnlineEnabled,
    repos,
    selectedRepoIds,
    searchAuthor,
    setSearchAuthor,
    setActiveAuthorKey,
  } = useAppStore(
    useShallow((s) => ({
      dashboard: s.dashboard,
      metric: s.metric,
      avatarsOnlineEnabled: s.settings.avatarsOnlineEnabled,
      repos: s.repos,
      selectedRepoIds: s.selectedRepoIds,
      searchAuthor: s.searchAuthor,
      setSearchAuthor: s.setSearchAuthor,
      setActiveAuthorKey: s.setActiveAuthorKey,
    }))
  );

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [selectedRepoIds, searchAuthor]);

  if (!dashboard) return null;

  const commitsOnly = isCommitsOnlySelection(repos, selectedRepoIds);
  const shown = dashboard.contributors.slice(0, visibleCount);
  const remaining = dashboard.contributors.length - shown.length;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Totals live in the page header (FilterHeader); this row keeps only the commits-only marker. */}
        <div className="text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-3">
          {commitsOnly && (
            <span className="px-1 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-default)] text-2xs">
              {t("commitsOnlyLabel")}
            </span>
          )}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2 top-2 text-[var(--text-muted)]" />
          <input
            value={searchAuthor}
            onChange={(e) => setSearchAuthor(e.target.value)}
            placeholder={t("filterContributorsPlaceholder")}
            className="pl-8 pr-3 py-1 min-h-7 text-xs rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] w-full sm:w-56"
          />
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-default)] p-10 text-center text-sm text-[var(--text-muted)] space-y-3">
          <div>{t("noContributionsFound")}</div>
          {searchAuthor.trim() !== "" && (
            <button
              type="button"
              onClick={() => setSearchAuthor("")}
              className="px-3 py-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-xs"
            >
              {t("clearLabel")}
            </button>
          )}
        </div>
      ) : enableLedger ? (
        <LedgerTable
          contributors={shown}
          buckets={dashboard.windowBuckets}
          sharedMaxY={dashboard.sharedMaxY}
          metric={metric}
          avatarsOnline={avatarsOnlineEnabled}
          multiRepo={selectedRepoIds.length > 1}
          commitsOnly={commitsOnly}
          totalCommits={dashboard.totalCommits}
          onSelect={setActiveAuthorKey}
          onMergeAlias={onOpenAliases}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {shown.map((c) => (
            <ContributorCard
              key={c.key}
              contributor={c}
              buckets={dashboard.windowBuckets}
              sharedMaxY={dashboard.sharedMaxY}
              metric={metric}
              avatarsOnline={avatarsOnlineEnabled}
              multiRepo={selectedRepoIds.length > 1}
              commitsOnly={commitsOnly}
              onSelect={() => setActiveAuthorKey(c.key)}
              onMergeAlias={onOpenAliases}
            />
          ))}
        </div>
      )}

      {remaining > 0 && (
        <div className="text-center pt-2">
          <button
            onClick={() => setVisibleCount((v) => v + PAGE_SIZE)}
            className="px-4 py-1 text-xs rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]"
          >
            {t("showMore")} ({remaining} {t("remaining")})
          </button>
        </div>
      )}
    </section>
  );
});
