import { useEffect, useRef, useState, memo } from "react";
import { Select } from "../common/Select";
import { ChevronDown, Download, Filter, SlidersHorizontal } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { isCommitsOnlySelection, useAppStore } from "../../store/useAppStore";
import type { MetricType, PeriodPreset } from "../../api/types";
import { usePlural, useT } from "../../i18n";
import { formatCount } from "../../utils/format";
import { RepoOwnerIcon } from "../common/AuthorAvatar";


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

  /* One disclosure at a time: Scope (branch/period/metric) or Filters. */
  const [openPopover, setOpenPopover] = useState<"scope" | "filters" | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const scopeBtnRef = useRef<HTMLButtonElement>(null);
  const filtersBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!openPopover) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      /* closing a disclosure must hand focus back to the button that opened it */
      const trigger = openPopover === "scope" ? scopeBtnRef : filtersBtnRef;
      setOpenPopover(null);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openPopover]);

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
  const periodLabel =
    periodPreset === "30d"
      ? t("periodShort30d")
      : periodPreset === "3m"
      ? t("periodShort3m")
      : periodPreset === "1y"
      ? t("periodShort1y")
      : periodPreset === "custom"
      ? t("periodShortCustom")
      : t("periodShortAll");
  const metricLabel =
    metric === "additions"
      ? t("metricShortAdditions")
      : metric === "deletions"
      ? t("metricShortDeletions")
      : t("metricShortCommits");
  /* what the collapsed Scope control shows: three settings in one line */
  const scopeSummary = `${branchLabel} · ${periodLabel} · ${metricLabel}`;

  /*
    Three secondary toggles used to sit in the same row as the three selects
    and the export button — eight controls of equal visual weight, none of
    them primary. They now live behind one "Filters" disclosure that shows how
    many of them deviate from the defaults.
  */
  const activeFilterCount = (excludeMerges !== true ? 1 : 0) + (firstParent !== false ? 1 : 0) + (noiseFilterEnabled !== true ? 1 : 0);

  return (
    <header className="p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-lg font-semibold tracking-tight">{t("contributors")}</h1>
            {singleRepo && (
              <span className="inline-flex items-center gap-2 text-xs text-[var(--text-muted)]">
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
              <span className="text-xs text-[var(--text-muted)]">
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
              <dd className="font-mono text-xs text-[var(--text-primary)]">{formatCount(dashboard.contributors.length)}</dd>
            </div>
            <div className="flex flex-col">
              <dt className="text-2xs text-[var(--text-muted)]">{t("commitsColumn")}</dt>
              <dd className="font-mono text-xs text-[var(--text-primary)]">{formatCount(dashboard.totalCommits)}</dd>
            </div>
            <div className="flex flex-col">
              <dt className="text-2xs text-[var(--text-muted)]">{t("colorAdditions")}</dt>
              <dd className="font-mono text-xs text-[var(--stat-add)]">+{formatCount(dashboard.totalAdditions)}</dd>
            </div>
            <div className="flex flex-col">
              <dt className="text-2xs text-[var(--text-muted)]">{t("colorDeletions")}</dt>
              <dd className="font-mono text-xs text-[var(--stat-del)]">−{formatCount(dashboard.totalDeletions)}</dd>
            </div>
          </dl>
        )}
      </div>

      {/*
        One primary action (Export) and two disclosures (Scope, Filters) —
        the three selects used to sit in this row at the same visual weight,
        which broke the 1-to-3 budget and wrapped the header onto two lines
        at 1100px. They now live behind Scope, with visible labels.
      */}
      <div ref={popoverRef} className="flex flex-wrap items-center gap-2 text-xs">
        <div className="relative">
          <button
            ref={scopeBtnRef}
            type="button"
            aria-expanded={openPopover === "scope"}
            aria-controls="dashboard-scope-panel"
            onClick={() => setOpenPopover((v) => (v === "scope" ? null : "scope"))}
            className="min-h-8 px-3 text-xs rounded-md flex items-center gap-1.5 border border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            <span>{t("scopeLabel")}</span>
            <span className="text-[var(--text-muted)] max-w-72 truncate">{scopeSummary}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform ${openPopover === "scope" ? "rotate-180" : ""}`}
            />
          </button>

          {openPopover === "scope" && (
            <div
              id="dashboard-scope-panel"
              role="group"
              aria-label={t("scopeLabel")}
              className="popover-panel absolute left-0 top-full mt-2 z-20 w-72 p-3 space-y-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-xl"
            >
              <div className="space-y-1">
                <span id="scope-branch-label" className="block text-2xs text-[var(--text-muted)]">
                  {t("branchFilterLabel")}
                </span>
                <Select
                  labelledBy="scope-branch-label"
                  className="w-full"
                  value={branchMode === "specific" ? `specific:${branchName}` : branchMode}
                  onChange={(v) => {
                    if (v === "default" || v === "all") setBranchFilter(v);
                    else setBranchFilter("specific", v.replace("specific:", ""));
                  }}
                  options={[
                    { value: "default", label: t("branchDefault") },
                    { value: "all", label: t("branchAll") },
                    ...branches.map((b) => ({ value: `specific:${b}`, label: `${t("branchPrefix")} ${b}` })),
                  ]}
                />
              </div>

              <div className="space-y-1">
                <span id="scope-period-label" className="block text-2xs text-[var(--text-muted)]">
                  {t("periodFilterLabel")}
                </span>
                <Select
                  labelledBy="scope-period-label"
                  className="w-full"
                  value={periodPreset}
                  onChange={(v) => setPeriodPreset(v as PeriodPreset)}
                  options={[
                    { value: "all", label: t("periodAll") },
                    { value: "30d", label: t("period30d") },
                    { value: "3m", label: t("period3m") },
                    { value: "1y", label: t("period1y") },
                    ...(periodPreset === "custom" ? [{ value: "custom", label: t("periodCustom") }] : []),
                  ]}
                />
              </div>

              <div className="space-y-1">
                <span id="scope-metric-label" className="block text-2xs text-[var(--text-muted)]">
                  {t("metricFilterLabel")}
                </span>
                <Select
                  labelledBy="scope-metric-label"
                  className="w-full"
                  value={metric}
                  title={commitsOnly ? t("lineStatsUnavailableCommitsOnly") : undefined}
                  onChange={(v) => setMetric(v as MetricType)}
                  options={[
                    { value: "commits", label: t("metricCommits") },
                    {
                      value: "additions",
                      label: `${t("metricAdditions")}${commitsOnly ? ` ${t("notApplicable")}` : ""}`,
                      disabled: commitsOnly,
                    },
                    {
                      value: "deletions",
                      label: `${t("metricDeletions")}${commitsOnly ? ` ${t("notApplicable")}` : ""}`,
                      disabled: commitsOnly,
                    },
                  ]}
                />
              </div>
            </div>
          )}
        </div>

        <div className="relative">
          <button
            ref={filtersBtnRef}
            type="button"
            aria-expanded={openPopover === "filters"}
            aria-controls="dashboard-filters-panel"
            onClick={() => setOpenPopover((v) => (v === "filters" ? null : "filters"))}
            className="min-h-8 px-3 text-xs rounded-md flex items-center gap-1 border border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <Filter className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            <span>{t("filtersLabel")}</span>
            {activeFilterCount > 0 && (
              <span className="min-w-4 h-4 px-1 rounded-full bg-[var(--accent-solid)] text-[var(--accent-fg)] text-2xs leading-4 text-center font-medium">
                {activeFilterCount}
              </span>
            )}
            <ChevronDown
              className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform ${openPopover === "filters" ? "rotate-180" : ""}`}
            />
          </button>

          {openPopover === "filters" && (
            <div
              id="dashboard-filters-panel"
              role="group"
              aria-label={t("filtersLabel")}
              className="popover-panel absolute left-0 top-full mt-2 z-20 w-60 p-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-xl"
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
                      setOpenPopover(null);
                      onOpenNoise();
                    }}
                    className="min-h-7 px-2 text-xs rounded-md w-full text-left hover:bg-[var(--bg-surface)] text-[var(--link)] cursor-pointer"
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
          className="min-h-8 px-3 text-xs rounded-md ml-auto flex items-center gap-1 bg-[var(--accent-solid)] hover:bg-[var(--accent-solid-hover)] text-[var(--accent-fg)] font-medium cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> {t("exportBtn")}
        </button>
      </div>
    </header>
  );
});
