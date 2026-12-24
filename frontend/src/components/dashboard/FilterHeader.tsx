import { useEffect, useRef, useState, memo } from "react";
import { ChevronDown, Download, Filter } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { isCommitsOnlySelection, useAppStore } from "../../store/useAppStore";
import type { MetricType, PeriodPreset } from "../../api/types";
import { usePlural, useT } from "../../i18n";
import { formatCount } from "../../utils/format";
import { RepoOwnerIcon } from "../common/AuthorAvatar";

const SELECT_CLASS =
  "h-8 px-2 rounded-md bg-transparent border border-[var(--border-default)] text-xs text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer";

function CheckboxRow({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  hint?: string;
}) {
  return (
    <label
      title={hint}
      className="flex items-center gap-2 px-2 py-1 rounded-md hover:bg-[var(--bg-surface)] cursor-pointer text-xs"
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-[var(--accent-solid)]"
      />
      <span>{label}</span>
    </label>
  );
}

export const FilterHeader = memo(function FilterHeader({ onOpenExport, onOpenNoise }: { onOpenExport: () => void; onOpenNoise: () => void }) {
  const t = useT();
  const plural = usePlural();
  const {
    repos,
    selectedRepoIds,
    avatarsOnlineEnabled,
    branches,
    branchMode,
    branchName,
    periodPreset,
    metric,
    excludeMerges,
    firstParent,
    noiseFilterEnabled,
    dashboard,
    setBranchFilter,
    setPeriodPreset,
    setMetric,
    setExcludeMerges,
    setFirstParent,
    setNoiseFilterEnabled,
  } = useAppStore(
    useShallow((s) => ({
      repos: s.repos,
      selectedRepoIds: s.selectedRepoIds,
      avatarsOnlineEnabled: s.settings.avatarsOnlineEnabled,
      branches: s.branches,
      branchMode: s.branchMode,
      branchName: s.branchName,
      periodPreset: s.periodPreset,
      metric: s.metric,
      excludeMerges: s.excludeMerges,
      firstParent: s.firstParent,
      noiseFilterEnabled: s.noiseFilterEnabled,
      dashboard: s.dashboard,
      setBranchFilter: s.setBranchFilter,
      setPeriodPreset: s.setPeriodPreset,
      setMetric: s.setMetric,
      setExcludeMerges: s.setExcludeMerges,
      setFirstParent: s.setFirstParent,
      setNoiseFilterEnabled: s.setNoiseFilterEnabled,
    }))
  );

  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!filtersOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (filtersRef.current && !filtersRef.current.contains(e.target as Node)) {
        setFiltersOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFiltersOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [filtersOpen]);

  const selectedRepos = repos.filter((r) => selectedRepoIds.includes(r.id));
  const singleRepo = selectedRepos.length === 1 ? selectedRepos[0] : null;
  const commitsOnly = isCommitsOnlySelection(repos, selectedRepoIds);

  const granLabel =
    dashboard?.resolvedGranularity === "day"
      ? t("granDay")
      : dashboard?.resolvedGranularity === "month"
      ? t("granMonth")
      : t("granWeek");
  const branchLabel = branchMode === "all" ? t("allBranches") : branchMode === "specific" ? branchName : t("defaultBranch");

  /*
    Three secondary toggles used to sit in the same row as the three selects
    and the export button — eight controls of equal visual weight, none of
    them primary. They now live behind one "Filters" disclosure that shows how
    many of them deviate from the defaults.
  */
  const activeFilterCount = (excludeMerges !== true ? 1 : 0) + (firstParent !== false ? 1 : 0) + (noiseFilterEnabled !== true ? 1 : 0);

  return (
    <header className="pb-4 border-b border-[var(--border-default)] space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{t("contributors")}</h1>
            {singleRepo && (
              <span className="inline-flex items-center gap-2 px-2 py-1 rounded-full text-xs border border-[var(--border-default)] bg-[var(--bg-surface)]">
                <RepoOwnerIcon
                  ownerName={singleRepo.ownerName}
                  ownerAvatarUrl={singleRepo.ownerAvatarUrl}
                  onlineEnabled={avatarsOnlineEnabled}
                  sizeClass="w-4 h-4"
                />
                <span className="font-medium">
                  {singleRepo.ownerName ? (
                    <>
                      <span className="text-[var(--text-muted)]">{singleRepo.ownerName} / </span>
                      {singleRepo.name}
                    </>
                  ) : (
                    singleRepo.name
                  )}
                </span>
              </span>
            )}
            {selectedRepos.length > 1 && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)]">
                {plural("reposSelectedPlural", selectedRepos.length)}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {t("contributionsPer")} {granLabel} {t("toBranch")} {branchLabel}
            {excludeMerges ? t("excludingMerges") : t("includingMerges")}
            {noiseFilterEnabled && dashboard?.noiseImpact?.activeRulesCount
              ? ` • ${dashboard.noiseImpact.activeRulesCount} ${t("noiseRulesActive")}`
              : ""}
          </p>
        </div>

        {/*
          The single place where totals are shown: the grid header and the
          insights panel used to repeat them.
        */}
        {dashboard && (
          <dl className="flex items-baseline gap-6">
            <div className="flex flex-col">
              <dt className="text-2xs text-[var(--text-muted)]">{t("contributorsLower")}</dt>
              <dd className="font-mono text-base text-[var(--text-primary)]">{formatCount(dashboard.contributors.length)}</dd>
            </div>
            <div className="flex flex-col">
              <dt className="text-2xs text-[var(--text-muted)]">{t("commitsColumn")}</dt>
              <dd className="font-mono text-base text-[var(--text-primary)]">{formatCount(dashboard.totalCommits)}</dd>
            </div>
            <div className="flex flex-col">
              <dt className="text-2xs text-[var(--text-muted)]">{t("colorAdditions")}</dt>
              <dd className="font-mono text-base text-[var(--stat-add)]">+{formatCount(dashboard.totalAdditions)}</dd>
            </div>
            <div className="flex flex-col">
              <dt className="text-2xs text-[var(--text-muted)]">{t("colorDeletions")}</dt>
              <dd className="font-mono text-base text-[var(--stat-del)]">−{formatCount(dashboard.totalDeletions)}</dd>
            </div>
          </dl>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <select
          aria-label={t("branchFilterLabel")}
          value={branchMode === "specific" ? `specific:${branchName}` : branchMode}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "default" || v === "all") setBranchFilter(v);
            else setBranchFilter("specific", v.replace("specific:", ""));
          }}
          className={SELECT_CLASS}
        >
          <option value="default">{t("branchDefault")}</option>
          <option value="all">{t("branchAll")}</option>
          {branches.map((b) => (
            <option key={b} value={`specific:${b}`}>
              {t("branchPrefix")} {b}
            </option>
          ))}
        </select>

        <select
          aria-label={t("periodFilterLabel")}
          value={periodPreset}
          onChange={(e) => setPeriodPreset(e.target.value as PeriodPreset)}
          className={SELECT_CLASS}
        >
          <option value="all">{t("periodAll")}</option>
          <option value="30d">{t("period30d")}</option>
          <option value="3m">{t("period3m")}</option>
          <option value="1y">{t("period1y")}</option>
          {periodPreset === "custom" && <option value="custom">{t("periodCustom")}</option>}
        </select>

        <select
          aria-label={t("metricFilterLabel")}
          value={metric}
          onChange={(e) => setMetric(e.target.value as MetricType)}
          title={commitsOnly ? t("lineStatsUnavailableCommitsOnly") : undefined}
          className={SELECT_CLASS}
        >
          <option value="commits">{t("metricCommits")}</option>
          <option value="additions" disabled={commitsOnly}>
            {t("metricAdditions")}
            {commitsOnly ? ` ${t("notApplicable")}` : ""}
          </option>
          <option value="deletions" disabled={commitsOnly}>
            {t("metricDeletions")}
            {commitsOnly ? ` ${t("notApplicable")}` : ""}
          </option>
        </select>

        <div ref={filtersRef} className="relative">
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="dashboard-filters-panel"
            onClick={() => setFiltersOpen((v) => !v)}
            className="flex items-center gap-1 h-8 px-2 rounded-md border border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <Filter className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            <span>{t("filtersLabel")}</span>
            {activeFilterCount > 0 && (
              <span className="min-w-4 h-4 px-1 rounded-full bg-[var(--accent-solid)] text-[var(--accent-fg)] text-2xs leading-4 text-center font-medium">
                {activeFilterCount}
              </span>
            )}
            <ChevronDown className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform ${filtersOpen ? "rotate-180" : ""}`} />
          </button>

          {filtersOpen && (
            <div
              id="dashboard-filters-panel"
              role="group"
              aria-label={t("filtersLabel")}
              className="absolute right-0 top-full mt-2 z-20 w-60 p-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-xl"
            >
              <CheckboxRow label={t("noMerges")} checked={excludeMerges} onChange={setExcludeMerges} />
              <CheckboxRow
                label={t("firstParentLabel")}
                hint={t("firstParentHint")}
                checked={firstParent}
                onChange={setFirstParent}
              />
              {!commitsOnly && (
                <>
                  <CheckboxRow label={t("noiseFilter")} checked={noiseFilterEnabled} onChange={setNoiseFilterEnabled} />
                  <button
                    type="button"
                    onClick={() => {
                      setFiltersOpen(false);
                      onOpenNoise();
                    }}
                    className="w-full text-left px-2 py-1 rounded-md hover:bg-[var(--bg-surface)] text-[var(--accent)] cursor-pointer"
                  >
                    {t("configureNoiseRules")}
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenExport}
          className="ml-auto flex items-center gap-1 h-8 px-3 rounded-md bg-[var(--accent-solid)] hover:bg-[var(--accent-solid-hover)] text-[var(--accent-fg)] font-medium cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> {t("exportBtn")}
        </button>
      </div>
    </header>
  );
});
