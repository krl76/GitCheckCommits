import { Download, Filter } from "lucide-react";
import { isCommitsOnlySelection, useAppStore } from "../../store/useAppStore";
import type { MetricType, PeriodPreset } from "../../api/types";
import { usePlural, useT } from "../../i18n";
import { RepoOwnerIcon } from "../common/AuthorAvatar";
import { Select } from "../common/Select";

export function FilterHeader({ onOpenExport, onOpenNoise }: { onOpenExport: () => void; onOpenNoise: () => void }) {
  const t = useT();
  const plural = usePlural();
  const {
    repos,
    selectedRepoIds,
    settings,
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
  } = useAppStore();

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

  return (
    <header className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[var(--border-default)]">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{t("contributors")}</h1>
          {singleRepo && (
            <span className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-xs border border-[var(--border-default)] bg-[var(--bg-surface)]">
              <RepoOwnerIcon
                ownerName={singleRepo.ownerName}
                ownerAvatarUrl={singleRepo.ownerAvatarUrl}
                onlineEnabled={settings.avatarsOnlineEnabled}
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
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)]">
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

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Select
          ariaLabel={t("branchDefault")}
          value={branchMode === "specific" ? `specific:${branchName}` : branchMode}
          onChange={(v) => {
            if (v === "default" || v === "all") setBranchFilter(v);
            else setBranchFilter("specific", v.replace("specific:", ""));
          }}
          options={[
            { value: "default", label: t("branchDefault") },
            { value: "all", label: t("branchAll") },
            ...branches.map((b) => ({
              value: `specific:${b}`,
              label: `${t("branchPrefix")} ${b}`,
            })),
          ]}
        />

        <Select
          ariaLabel={t("periodAll")}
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

        <Select
          ariaLabel={t("metricCommits")}
          value={metric}
          onChange={(v) => setMetric(v as MetricType)}
          title={commitsOnly ? t("lineStatsUnavailableCommitsOnly") : undefined}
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

        <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-default)] cursor-pointer">
          <input
            type="checkbox"
            checked={excludeMerges}
            onChange={(e) => setExcludeMerges(e.target.checked)}
            className="accent-[#1f6feb]"
          />
          <span>{t("noMerges")}</span>
        </label>

        <label
          title={t("firstParentHint")}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-default)] cursor-pointer"
        >
          <input
            type="checkbox"
            checked={firstParent}
            onChange={(e) => setFirstParent(e.target.checked)}
            className="accent-[#1f6feb]"
          />
          <span>{t("firstParentLabel")}</span>
        </label>

        {!commitsOnly && (
          <div className="flex items-center rounded-md bg-[var(--bg-elevated)] border border-[var(--border-default)]">
            <label className="flex items-center gap-1.5 px-2.5 py-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={noiseFilterEnabled}
                onChange={(e) => setNoiseFilterEnabled(e.target.checked)}
                className="accent-[#1f6feb]"
              />
              <span>{t("noiseFilter")}</span>
            </label>
            <button
              onClick={onOpenNoise}
              title={t("configureNoiseRules")}
              className="px-2 py-1.5 border-l border-[var(--border-default)] hover:bg-[var(--bg-surface)]"
            >
              <Filter className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <button
          onClick={onOpenExport}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#238636] hover:bg-[#2ea043] text-white font-medium"
        >
          <Download className="w-3.5 h-3.5" /> {t("exportBtn")}
        </button>
      </div>
    </header>
  );
}
