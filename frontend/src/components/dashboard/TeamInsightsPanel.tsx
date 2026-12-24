import { useEffect, useMemo, useRef, useState, memo } from "react";
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Clock,
  FileCode2,
  FolderGit2,
  Moon,
  ShieldAlert,
  Sun,
} from "lucide-react";
import { api } from "../../api/client";
import type { TeamInsights } from "../../api/types";
import { useT } from "../../i18n";
import { buildAnalyticsQuery, useAppStore } from "../../store/useAppStore";
import { heatCellColor } from "../../utils/heatGrid";
import { formatCount } from "../../utils/format";

const WEEKDAY_KEYS = ["dayMon", "dayTue", "dayWed", "dayThu", "dayFri", "daySat", "daySun"] as const;
const HOURS = Array.from({ length: 24 }, (_, i) => i);

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

function busFactorStyle(bf: number): string {
  if (bf <= 1) return "border-[var(--stat-del)]/50 bg-[var(--stat-del)]/15 text-[var(--stat-del)]";
  if (bf === 2) return "border-[var(--stat-warn)]/50 bg-[var(--stat-warn)]/15 text-[var(--stat-warn)]";
  return "border-[var(--stat-add)]/50 bg-[var(--stat-add)]/15 text-[var(--stat-add)]";
}

/* Metrics are rendered as unbordered label/value pairs: one pill in the header carries the headline, everything else is a quiet monospace row. */
function MetricPair({ label, value }: { label: string; value: string }) {
  return (
    <span className="whitespace-nowrap text-2xs">
      <span className="text-[var(--text-muted)]">{label}</span>{" "}
      <strong className="font-mono font-medium text-[var(--text-primary)]">{value}</strong>
    </span>
  );
}

export const TeamInsightsPanel = memo(function TeamInsightsPanel({ commitsOnly = false }: { commitsOnly?: boolean }) {
  const t = useT();
  const selectedRepoIds = useAppStore((s) => s.selectedRepoIds);
  const buildQuery = useAppStore((s) => s.buildQuery);
  /*
    The fingerprint is a primitive selected from the store, so it is computed
    once per store change instead of JSON.stringify-ing the query on every
    render, and the panel only re-renders when the query actually differs.
  */
  const queryKey = useAppStore((s) => JSON.stringify(buildAnalyticsQuery(s)));
  const [insights, setInsights] = useState<TeamInsights | null>(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const tipRef = useRef<HTMLDivElement>(null);
  const tipWhenRef = useRef<HTMLSpanElement>(null);
  const tipCountRef = useRef<HTMLElement>(null);
  const tipUnitRef = useRef<HTMLSpanElement>(null);
  const tipCellRef = useRef("");

  useEffect(() => {
    if (selectedRepoIds.length === 0) {
      setInsights(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void api
      .getTeamInsights(buildQuery())
      .then((res) => {
        if (!cancelled) {
          setInsights(res);
          if (res.totalCommits > 0) {
            setExpanded(true);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setInsights(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedRepoIds, queryKey, buildQuery]);

  const maxHeat = useMemo(() => {
    if (!insights?.heatmap) return 0;
    let m = 0;
    for (const row of insights.heatmap) {
      if (!row) continue;
      for (const v of row) {
        if (v > m) m = v;
      }
    }
    return m;
  }, [insights]);

  // Sorting the hygiene breakdown used to happen inline on every render.
  const typeCounts = useMemo(
    () =>
      insights?.commitHygiene
        ? Object.entries(insights.commitHygiene.typeCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 8)
        : [],
    [insights]
  );

  if (!loading && (!insights || insights.totalCommits === 0)) {
    return null;
  }

  /*
    Tooltip content and position are written straight to the DOM node: the
    panel used to setState on every mousemove over the 168 heatmap cells,
    re-rendering the whole panel (and both tables) dozens of times a second.
  */
  const showTip = (clientX: number, clientY: number, dayIdx: number, hour: number, count: number) => {
    const el = tipRef.current;
    if (!el) return;
    const cellKey = `${dayIdx}-${hour}`;
    if (tipCellRef.current !== cellKey) {
      tipCellRef.current = cellKey;
      if (tipWhenRef.current) tipWhenRef.current.textContent = `${weekdays[dayIdx]} ${formatHour(hour)}`;
      if (tipCountRef.current) tipCountRef.current.textContent = String(count);
      if (tipUnitRef.current) tipUnitRef.current.textContent = count === 1 ? t("commitSingular") : t("commitsLower");
    }
    const viewportWidth = typeof window !== "undefined" ? window.innerWidth : clientX + 212;
    el.style.left = `${Math.min(viewportWidth - 200, Math.max(8, clientX + 12))}px`;
    el.style.top = `${Math.max(8, clientY - 10)}px`;
    el.style.display = "block";
  };

  const hideTip = () => {
    tipCellRef.current = "";
    if (tipRef.current) tipRef.current.style.display = "none";
  };

  const chronotypeLabel =
    insights?.chronotype === "owl"
      ? t("chronotypeOwl")
      : insights?.chronotype === "lark"
      ? t("chronotypeLark")
      : t("chronotypeBalanced");

  const weekdays = WEEKDAY_KEYS.map((k) => t(k));
  const peakLabel = insights
    ? `${weekdays[insights.peakWeekday] ?? weekdays[0]} ${formatHour(insights.peakHour)}`
    : "—";

  return (
    <section
      data-testid="team-insights-panel"
      className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-[var(--bg-elevated)]/40 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2">
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
          ) : (
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
          )}
          <Activity className="w-4 h-4 text-[var(--accent)]" />
          <h2 className="text-sm font-semibold">{t("teamInsights")}</h2>
          {loading && <span className="text-2xs text-[var(--text-muted)]">{t("loading")}</span>}
        </div>

        {insights && insights.totalCommits > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--accent)]/40 bg-[var(--accent-quiet)] text-[var(--accent)] font-medium">
              {insights.chronotype ==="owl" ? (
                <Moon className="w-3 h-3" />
              ) : insights.chronotype ==="lark" ? (
                <Sun className="w-3 h-3" />
              ) : (
                <Clock className="w-3 h-3" />
              )}
              {chronotypeLabel}
            </span>
            <MetricPair label={t("weekendLabel")} value={`${insights.weekendPct.toFixed(1)}%`} />
            <MetricPair label={t("nightLabel")} value={`${insights.nightPct.toFixed(1)}%`} />
            <MetricPair label={t("peakLabel")} value={peakLabel} />
          </div>
        )}
      </button>

      {expanded && insights && insights.totalCommits > 0 && (
        <div className="px-4 pb-4 pt-2 border-t border-[var(--border-default)] space-y-4">
          {/* Top row: Heatmap + Churn KPIs */}
          <div className={`grid grid-cols-1 ${commitsOnly ?"" :"xl:grid-cols-4"} gap-4 items-start`}>
            <div className={`${commitsOnly ?"" :"xl:col-span-3"} space-y-2 min-w-0`}>
              <div className="flex items-center justify-between text-2xs text-[var(--text-muted)]">
                <span className="font-medium text-[var(--text-primary)]">{t("weekdayHourHeatmap")}</span>
                <div className="flex items-center gap-1">
                  <span>{t("heatmapLess")}</span>
                  {[0, 0.25, 0.5, 0.75, 1].map((r) => (
                    <span
                      key={r}
                      className="w-2.5 h-2.5 rounded-[2px] border border-[var(--border-default)]/40"
                      style={{ backgroundColor: heatCellColor(r === 0 ? 0 : Math.max(1, Math.round(r * maxHeat)), maxHeat) }}
                    />
                  ))}
                  <span>{t("heatmapMore")}</span>
                </div>
              </div>

              <div className="overflow-x-auto pb-1">
                {/*
                  A 168-cell heatmap is one picture, not 168 controls: the cells are
                  hover-only (no keyboard path), so per-cell aria-labels were dead
                  ARIA. The grid carries one summary label instead.
                */}
                <div
                  role="img"
                  aria-label={t("heatmapLabel")}
                  className="inline-grid gap-1 items-center"
                  style={{ gridTemplateColumns:"34px repeat(24, minmax(14px, 1fr))" }}
                  onMouseLeave={hideTip}
                >
                  <div />
                  {HOURS.map((h) => (
                    <div
                      key={`hdr-${h}`}
                      className="text-2xs text-center text-[var(--text-muted)] font-mono select-none"
                    >
                      {h % 3 === 0 ? String(h).padStart(2,"0") :""}
                    </div>
                  ))}

                  {weekdays.map((day, dIdx) => (
                    <div key={WEEKDAY_KEYS[dIdx]} className="contents">
                      <div className="text-2xs text-[var(--text-muted)] pr-1 select-none">{day}</div>
                      {HOURS.map((h) => {
                        const count = insights.heatmap?.[dIdx]?.[h] ?? 0;
                        return (
                          <div
                            key={`${dIdx}-${h}`}
                            data-testid={`heat-cell-${dIdx}-${h}`}
                            aria-hidden="true"
                            onMouseEnter={(e) => showTip(e.clientX, e.clientY, dIdx, h, count)}
                            onMouseMove={(e) => showTip(e.clientX, e.clientY, dIdx, h, count)}
                            className="h-4 min-w-[14px] rounded-[2px] border border-[var(--border-default)]/30 transition-transform hover:scale-110"
                            style={{ backgroundColor: heatCellColor(count, maxHeat) }}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {!commitsOnly && (
              <div className="grid grid-cols-2 xl:grid-cols-1 gap-2">
                <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
                  <div className="text-2xs  tracking-wider text-[var(--text-muted)]">
                    {t("churnRatioLabel")}
                  </div>
                  <div className="mt-1 text-xl font-semibold font-mono text-[var(--text-primary)]">
                    {insights.churnRatio.toFixed(2)}×
                  </div>
                  <div className="text-2xs text-[var(--text-muted)] mt-0.5">{t("deletionsOverAdditions")}</div>
                </div>
                <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
                  <div className="text-2xs  tracking-wider text-[var(--text-muted)]">
                    {t("avgCommitSizeLabel")}
                  </div>
                  <div className="mt-1 text-xl font-semibold font-mono text-[var(--accent)]">
                    {insights.avgCommitSize.toFixed(1)}
                  </div>
                  <div className="text-2xs text-[var(--text-muted)] mt-0.5">{t("linesPerCommit")}</div>
                </div>
              </div>
            )}
          </div>

          {insights.commitHygiene && insights.commitHygiene.total > 0 && (
            <div
              data-testid="commit-hygiene"
              className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                <span>{t("commitHygieneTitle")}</span>
                <span className="text-2xs font-mono text-[var(--text-muted)]">
                  {t("conventionalPctLabel")}: {insights.commitHygiene.conventionalPct.toFixed(1)}% (
                  {insights.commitHygiene.conventional}/{insights.commitHygiene.total})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs">
                {typeCounts.map(([type, count]) => (
                  <MetricPair key={type} label={type} value={String(count)} />
                ))}
                <MetricPair label={t("fixupWipLabel")} value={String(insights.commitHygiene.fixupWip)} />
                <MetricPair label={t("avgSubjectLenLabel")} value={insights.commitHygiene.avgSubjectLen.toFixed(1)} />
                <MetricPair label={t("longSubjectsLabel")} value={String(insights.commitHygiene.longSubjects)} />
              </div>
            </div>
          )}

          {commitsOnly ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-2xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <MetricPair label={t("peakLabel")} value={peakLabel} />
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--stat-warn)]/40 bg-[var(--stat-warn)]/10 text-[var(--stat-warn)] text-2xs">
                <ShieldAlert className="w-3 h-3 shrink-0" />
                {t("commitsOnlyInsightsNote")}
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 space-y-2 min-w-0">
              <div className="flex items-center gap-1 text-xs font-semibold">
                <FileCode2 className="w-3.5 h-3.5 text-[var(--stat-warn)]" />
                <span>{t("hotspotsTitle")}</span>
              </div>
              {(insights.hotspots ?? []).length === 0 ? (
                <div className="text-2xs text-[var(--text-muted)] py-3">{t("noHotspots")}</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-2xs">
                    <thead>
                      <tr className="text-left text-[var(--text-muted)] border-b border-[var(--border-default)]">
                        <th className="pb-1 font-medium">{t("fileColumn")}</th>
                        <th className="pb-1 font-medium text-right whitespace-nowrap pl-2">{t("commitsColumn")}</th>
                        <th className="pb-1 font-medium text-right whitespace-nowrap pl-2">+/-</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-default)]/50">
                      {(insights.hotspots ?? []).slice(0, 8).map((hs) => (
                        <tr key={hs.filePath}>
                          <td className="py-1 font-mono text-[var(--text-primary)] truncate max-w-[240px]" title={hs.filePath}>
                            {hs.filePath}
                          </td>
                          <td className="py-1 text-right font-mono text-[var(--text-muted)] pl-2 whitespace-nowrap">
                            {formatCount(hs.commits)}
                          </td>
                          <td className="py-1 text-right font-mono pl-2 whitespace-nowrap">
                            <span className="text-[var(--stat-add)]">+{formatCount(hs.additions)}</span>{" "}
                            <span className="text-[var(--stat-del)]">-{formatCount(hs.deletions)}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 space-y-2 min-w-0">
              <div className="flex items-center gap-1 text-xs font-semibold">
                <FolderGit2 className="w-3.5 h-3.5 text-[var(--stat-add)]" />
                <span>{t("codeOwnershipTitle")}</span>
              </div>
              {insights.ownership.length === 0 ? (
                <div className="text-2xs text-[var(--text-muted)] py-3">{t("noOwnership")}</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-2xs">
                    <thead>
                      <tr className="text-left text-[var(--text-muted)] border-b border-[var(--border-default)]">
                        <th className="pb-1 font-medium">{t("directoryColumn")}</th>
                        <th className="pb-1 font-medium pl-2">{t("topOwnerColumn")}</th>
                        <th className="pb-1 font-medium text-right pl-2 whitespace-nowrap">{t("shareColumn")}</th>
                        <th className="pb-1 font-medium text-right pl-2 whitespace-nowrap">BF</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-default)]/50">
                      {insights.ownership.slice(0, 8).map((own) => (
                        <tr key={own.directory}>
                          <td className="py-1 font-mono text-[var(--text-primary)] truncate max-w-[160px]" title={own.directory}>
                            {own.directory}
                          </td>
                          <td className="py-1 pl-2 text-[var(--text-muted)] truncate max-w-[130px]" title={own.topAuthor}>
                            {own.topAuthor}
                          </td>
                          <td className="py-1 text-right font-mono text-[var(--text-primary)] pl-2 whitespace-nowrap">
                            {own.sharePct.toFixed(0)}%
                          </td>
                          <td className="py-1 text-right pl-2 whitespace-nowrap">
                            <span
                              title={t("busFactorTooltip")}
                              className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded-full border text-2xs font-mono ${busFactorStyle(own.busFactor)}`}
                            >
                              {own.busFactor <= 1 && <ShieldAlert className="w-2.5 h-2.5" />}
                              {own.busFactor}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
          )}
        </div>
      )}

      <div
        ref={tipRef}
        role="tooltip"
        className="hidden fixed left-0 top-0 z-50 -translate-y-full pointer-events-none rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1 text-2xs shadow-lg font-mono"
      >
        <span ref={tipWhenRef} /> — <strong ref={tipCountRef} /> <span ref={tipUnitRef} />
      </div>
    </section>
  );
});
