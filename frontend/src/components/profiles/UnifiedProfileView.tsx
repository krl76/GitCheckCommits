import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { EChartsOption } from "echarts";
import { categoryColor, chartTokens, withAlpha } from "../../utils/tokens";
import { prefersReducedMotion } from "../../utils/motion";
import { heatCellColor, nextHeatIndex } from "../../utils/heatGrid";
import {
  CheckCircle2,
  Download,
  Flame,
  GitFork,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { api } from "../../api/client";
import type {
  GitHubProfile,
  GitHubProfileActivity,
  GitHubProfileRepo,
  YearActivityPayload,
  YearRepoContribution,
} from "../../api/types";
import { usePlural, useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { formatCount, getInitials } from "../../utils/format";
import { openExternalUrl } from "../../utils/openExternal";
import { EChartBox } from "../charts/EChartBox";
// WrappedModal pulls in its own slide renderer and the poster canvas: keep it
// out of the entry chunk and load it the first time the modal is opened.
const WrappedModal = lazy(() =>
  import("../modals/WrappedModal").then((m) => ({ default: m.WrappedModal }))
);

const DAY_MS = 86_400_000;
function formatDayUTC(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function parseDayUTC(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y || 1970, (m || 1) - 1, d || 1);
}

function computeContributionGrid(
  activity: GitHubProfileActivity[],
  rangeStart?: string,
  rangeEnd?: string
) {
  const byDay = new Map<string, number>();
  let maxCommits = 0;
  for (const a of activity) {
    if (!a.dayBucket) continue;
    const prev = byDay.get(a.dayBucket) ?? 0;
    const next = prev + a.commits;
    byDay.set(a.dayBucket, next);
    if (next > maxCommits) maxCommits = next;
  }

  const todayMs = Date.UTC(
    new Date().getUTCFullYear(),
    new Date().getUTCMonth(),
    new Date().getUTCDate()
  );
  const firstMs = rangeStart ? parseDayUTC(rangeStart) : todayMs - 364 * DAY_MS;
  const lastMs = rangeEnd ? parseDayUTC(rangeEnd) : todayMs;

  let longestStreak = 0;
  let run = 0;
  for (let ms = firstMs; ms <= lastMs; ms += DAY_MS) {
    if ((byDay.get(formatDayUTC(ms)) ?? 0) > 0) {
      run += 1;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 0;
    }
  }

  let currentStreak = 0;
  let cursorMs = lastMs;
  if ((byDay.get(formatDayUTC(cursorMs)) ?? 0) === 0) {
    cursorMs -= DAY_MS;
  }
  while (cursorMs >= firstMs) {
    if ((byDay.get(formatDayUTC(cursorMs)) ?? 0) > 0) {
      currentStreak += 1;
      cursorMs -= DAY_MS;
    } else {
      break;
    }
  }

  const startDow = new Date(firstMs).getUTCDay();
  const gridStartMs = firstMs - startDow * DAY_MS;
  const endDow = new Date(lastMs).getUTCDay();
  const gridEndMs = lastMs + (6 - endDow) * DAY_MS;

  const weeks: Array<Array<{ date: string; commits: number } | null>> = [];
  let currentWeek: Array<{ date: string; commits: number } | null> = [];
  for (let ms = gridStartMs; ms <= gridEndMs; ms += DAY_MS) {
    if (ms < firstMs || ms > lastMs) {
      currentWeek.push(null);
    } else {
      const date = formatDayUTC(ms);
      currentWeek.push({ date, commits: byDay.get(date) ?? 0 });
    }
    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
  }
  if (currentWeek.length > 0) {
    while (currentWeek.length < 7) currentWeek.push(null);
    weeks.push(currentWeek);
  }

  return { currentStreak, longestStreak, maxCommits, weeks };
}

function computeLanguageStats(repos: GitHubProfileRepo[]) {
  const counts = new Map<string, number>();
  let total = 0;
  for (const r of repos) {
    const lang = r.language?.trim();
    if (!lang) continue;
    counts.set(lang, (counts.get(lang) ?? 0) + 1);
    total += 1;
  }
  const items = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([language, count], idx) => ({
      language,
      count,
      percentage: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
      color: categoryColor(idx),
    }));
  return { total, items };
}

function formatPushed(unix: number | null): string {
  if (!unix) return "—";
  return new Date(unix * 1000).toLocaleDateString();
}

interface UnifiedRepoItem extends GitHubProfileRepo {
  provider: "github" | "gitlab";
  memberLogin: string;
}

export function UnifiedProfileView() {
  const t = useT();
  const plural = usePlural();
  const {
    unifiedProfiles,
    activeUnifiedProfileId,
    profiles,
    profileDetails,
    syncingProfileIds,
    syncGitHubProfile,
    deleteUnifiedProfile,
    selectOnlyProfile,
    selectOnlyRepo,
    refreshRepos,
    setToast,
  } = useAppStore(
    useShallow((s) => ({
      unifiedProfiles: s.unifiedProfiles,
      activeUnifiedProfileId: s.activeUnifiedProfileId,
      profiles: s.profiles,
      profileDetails: s.profileDetails,
      syncingProfileIds: s.syncingProfileIds,
      syncGitHubProfile: s.syncGitHubProfile,
      deleteUnifiedProfile: s.deleteUnifiedProfile,
      selectOnlyProfile: s.selectOnlyProfile,
      selectOnlyRepo: s.selectOnlyRepo,
      refreshRepos: s.refreshRepos,
      setToast: s.setToast,
    }))
  );

  const currentYear = new Date().getUTCFullYear();
  const [selectedYear, setSelectedYear] = useState<number | "all">("all");
  const [yearCache, setYearCache] = useState<Record<string, YearActivityPayload>>({});
  const [loadingYear, setLoadingYear] = useState(false);
  const [repoFilter, setRepoFilter] = useState("");
  const [trackingUrl, setTrackingUrl] = useState<string | null>(null);
  const [wrappedOpen, setWrappedOpen] = useState(false);
  /*
    Roving tabindex: the year heatmap is one tab stop, arrow keys move between
    days (7 rows, column-major). 365 buttons used to be 365 tab stops.
  */
  const heatRef = useRef<HTMLDivElement>(null);
  const [focusedHeatDate, setFocusedHeatDate] = useState<string | null>(null);
  const handleHeatKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const cells = Array.from(heatRef.current?.querySelectorAll<HTMLButtonElement>("[data-heat-cell]") ?? []);
    const current = cells.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0) return;
    const next = nextHeatIndex(current, e.key, cells.length);
    if (next === null) return;
    e.preventDefault();
    cells[next]?.focus();
    setFocusedHeatDate(cells[next]?.dataset.heatCell ?? null);
  };
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const unified = unifiedProfiles.find((u) => u.id === activeUnifiedProfileId) ?? null;

  const memberProfiles = useMemo(() => {
    if (!unified) return [];
    return unified.memberIds
      .map((id) => profiles.find((p) => p.id === id))
      .filter((p): p is GitHubProfile => Boolean(p));
  }, [unified, profiles]);

  const memberDetails = useMemo(() => {
    if (!unified) return [];
    return unified.memberIds
      .map((id) => profileDetails[id])
      .filter((d): d is NonNullable<typeof d> => Boolean(d));
  }, [unified, profileDetails]);

  const hasGH = memberProfiles.some((p) => p.provider !== "gitlab");
  const hasGL = memberProfiles.some((p) => p.provider === "gitlab");
  const badgeLabel = hasGH && hasGL ? "GH+GL" : t("unifiedBadge");
  const anySyncing = unified ? unified.memberIds.some((id) => syncingProfileIds[id]) : false;

  const yearCacheKey = unified ? `${unified.id}:${selectedYear}` : "";

  useEffect(() => {
    if (!unified || selectedYear === "all") return;
    if (yearCache[yearCacheKey]) return;
    let cancelled = false;
    setLoadingYear(true);
    void Promise.all(
      unified.memberIds.map((id) =>
        api.fetchGitHubYearActivity(id, selectedYear).catch(() => null)
      )
    )
      .then((results) => {
        if (cancelled) return;
        const dayMap = new Map<string, GitHubProfileActivity>();
        const repoMap = new Map<string, YearRepoContribution>();
        let total = 0;
        for (const res of results) {
          if (!res) continue;
          total += res.total;
          for (const a of res.activity) {
            const existing = dayMap.get(a.dayBucket);
            if (existing) {
              existing.commits += a.commits;
              existing.prs += a.prs;
              existing.issues += a.issues;
            } else {
              dayMap.set(a.dayBucket, { ...a, profileId: 0 });
            }
          }
          for (const r of res.topRepos) {
            const key = r.fullName.toLowerCase();
            const existing = repoMap.get(key);
            if (existing) {
              existing.commits += r.commits;
            } else {
              repoMap.set(key, { ...r });
            }
          }
        }
        const merged: YearActivityPayload = {
          year: selectedYear,
          activity: Array.from(dayMap.values()).sort((a, b) =>
            a.dayBucket.localeCompare(b.dayBucket)
          ),
          topRepos: Array.from(repoMap.values()).sort((a, b) => b.commits - a.commits),
          total,
        };
        setYearCache((prev) => ({ ...prev, [yearCacheKey]: merged }));
      })
      .finally(() => {
        if (!cancelled) setLoadingYear(false);
      });
    return () => {
      cancelled = true;
    };
  }, [unified, selectedYear, yearCache, yearCacheKey]);

  const combinedStats = useMemo(() => {
    let publicRepos = 0;
    let totalStars = 0;
    let followers = 0;
    let recentCommits = 0;
    let localCommits = 0;
    for (const d of memberDetails) {
      publicRepos += d.profile.publicRepos;
      totalStars += d.totalStars;
      followers += d.profile.followers;
      recentCommits += d.recentCommits;
      localCommits += d.localCommits;
    }
    return { publicRepos, totalStars, followers, recentCommits, localCommits };
  }, [memberDetails]);

  const combinedActivity = useMemo(() => {
    if (selectedYear !== "all" && yearCache[yearCacheKey]) {
      return yearCache[yearCacheKey].activity;
    }
    const dayMap = new Map<string, GitHubProfileActivity>();
    for (const d of memberDetails) {
      for (const a of d.activity) {
        if (!a.dayBucket) continue;
        const existing = dayMap.get(a.dayBucket);
        if (existing) {
          existing.commits += a.commits;
          existing.prs += a.prs;
          existing.issues += a.issues;
        } else {
          dayMap.set(a.dayBucket, { ...a, profileId: 0 });
        }
      }
    }
    return Array.from(dayMap.values()).sort((a, b) => a.dayBucket.localeCompare(b.dayBucket));
  }, [memberDetails, selectedYear, yearCache, yearCacheKey]);

  const combinedTotalCommits = useMemo(() => {
    if (selectedYear !== "all" && yearCache[yearCacheKey]) {
      return yearCache[yearCacheKey].total;
    }
    return combinedActivity.reduce((sum, a) => sum + a.commits, 0);
  }, [combinedActivity, selectedYear, yearCache, yearCacheKey]);

  const combinedRepos = useMemo<UnifiedRepoItem[]>(() => {
    const out: UnifiedRepoItem[] = [];
    const seen = new Set<string>();
    for (const d of memberDetails) {
      const provider: "github" | "gitlab" = d.profile.provider === "gitlab" ? "gitlab" : "github";
      for (const r of d.repos) {
        const key = `${provider}:${(r.fullName || r.repoName).toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ ...r, provider, memberLogin: d.profile.login });
      }
    }
    return out.sort((a, b) => b.stars - a.stars || (b.pushedAt ?? 0) - (a.pushedAt ?? 0));
  }, [memberDetails]);

  const repoLanguageMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of combinedRepos) {
      if (r.language) {
        map.set(r.fullName.toLowerCase(), r.language);
        map.set(r.repoName.toLowerCase(), r.language);
      }
    }
    return map;
  }, [combinedRepos]);

  const allRepoLanguages = useMemo(() => computeLanguageStats(combinedRepos), [combinedRepos]);

  const activeYearPayload = selectedYear !== "all" ? yearCache[yearCacheKey] ?? null : null;

  const yearLanguages = useMemo(() => {
    if (!activeYearPayload || activeYearPayload.topRepos.length === 0) return null;
    const counts = new Map<string, number>();
    let total = 0;
    for (const r of activeYearPayload.topRepos) {
      const lang =
        r.language?.trim() ||
        repoLanguageMap.get(r.fullName.toLowerCase()) ||
        repoLanguageMap.get((r.fullName.split("/").pop() ?? "").toLowerCase()) ||
        "";
      if (!lang) continue;
      counts.set(lang, (counts.get(lang) ?? 0) + r.commits);
      total += r.commits;
    }
    if (total === 0) return null;
    const items = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([language, count], idx) => ({
        language,
        count,
        percentage: Math.round((count / total) * 1000) / 10,
        color: categoryColor(idx),
      }));
    return { total, items };
  }, [activeYearPayload, repoLanguageMap]);

  const heatmapRangeStart = selectedYear === "all" ? undefined : `${selectedYear}-01-01`;
  const heatmapRangeEnd =
    selectedYear === "all"
      ? undefined
      : selectedYear === currentYear
      ? formatDayUTC(
          Date.UTC(
            new Date().getUTCFullYear(),
            new Date().getUTCMonth(),
            new Date().getUTCDate()
          )
        )
      : `${selectedYear}-12-31`;

  const contributionStats = useMemo(
    () => computeContributionGrid(combinedActivity, heatmapRangeStart, heatmapRangeEnd),
    [combinedActivity, heatmapRangeStart, heatmapRangeEnd]
  );

  const activityOption = useMemo<EChartsOption>(() => {
    const dates = combinedActivity.map((a) => a.dayBucket);
    const values = combinedActivity.map((a) => a.commits);
    return {
      animationDuration: prefersReducedMotion() ? 0 : 220,
      backgroundColor: "transparent",
      tooltip: {
        trigger: "axis",
        backgroundColor: chartTokens().bgSurface,
        borderColor: chartTokens().borderDefault,
        textStyle: { color: chartTokens().textPrimary, fontSize: 12 },
      },
      grid: { left: 36, right: 14, top: 14, bottom: 26 },
      xAxis: {
        type: "category",
        data: dates,
        axisLabel: { color: chartTokens().textMuted, fontSize: 10 },
        axisLine: { lineStyle: { color: chartTokens().borderDefault } },
      },
      yAxis: {
        type: "value",
        minInterval: 1,
        axisLabel: { color: chartTokens().textMuted, fontSize: 10 },
        splitLine: { lineStyle: { color: withAlpha(chartTokens().borderDefault, 0.5) } },
      },
      series: [
        {
          name: t("commitsColumn"),
          type: "bar",
          data: values.map((v, idx) => ({
            value: v,
            itemStyle: {
              color: dates[idx] === selectedDay ? chartTokens().accent : chartTokens().accentSolid,
              borderRadius: [2, 2, 0, 0],
            },
          })),
          barMaxWidth: 16,
        },
      ],
    };
  }, [combinedActivity, selectedDay, t]);

  const filteredRepos = useMemo(() => {
    const q = repoFilter.trim().toLowerCase();
    if (!q) return combinedRepos;
    return combinedRepos.filter(
      (r) =>
        r.repoName.toLowerCase().includes(q) ||
        r.fullName.toLowerCase().includes(q) ||
        r.language.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
    );
  }, [combinedRepos, repoFilter]);

  if (!unified) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-[var(--text-muted)]">
        {t("selectProfileHint")}
      </div>
    );
  }

  const syntheticProfile: GitHubProfile = {
    id: 0,
    login: unified.displayName,
    displayName: unified.displayName,
    avatarUrl: unified.avatarUrl || memberProfiles[0]?.avatarUrl || "",
    bio: `${t("combinedFrom")} ${memberProfiles.map((m) => `@${m.login}`).join(" + ")}`,
    company: "",
    location: "",
    blog: "",
    htmlUrl: memberProfiles[0]?.htmlUrl ?? "",
    publicRepos: combinedStats.publicRepos,
    followers: combinedStats.followers,
    following: 0,
    githubCreatedAt: null,
    isSelf: false,
    hasToken: false,
    lastSyncedAt: null,
    lastError: "",
    createdAt: unified.createdAt,
  };

  const handleRefreshAll = () => {
    void Promise.all(unified.memberIds.map((id) => syncGitHubProfile(id)));
  };

  const handleTrackRepo = async (repo: UnifiedRepoItem) => {
    if (repo.trackedRepoId) {
      selectOnlyRepo(repo.trackedRepoId);
      return;
    }
    setTrackingUrl(repo.cloneUrl);
    try {
      const added = await api.trackGitHubProfileRepo(
        repo.profileId,
        repo.cloneUrl,
        repo.repoName,
        "full"
      );
      await refreshRepos();
      setToast(`Tracking ${added.name}`);
    } catch (err) {
      setToast(String(err));
    } finally {
      setTrackingUrl(null);
    }
  };

  const wrappedYear = selectedYear === "all" ? currentYear : selectedYear;
  const wrappedLanguages = (yearLanguages ?? allRepoLanguages).items;

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Header card */}
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4 min-w-0">
          {syntheticProfile.avatarUrl ? (
            <img
              src={syntheticProfile.avatarUrl}
              alt={unified.displayName}
              className="w-16 h-16 rounded-full object-cover border border-[var(--border-default)] shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-[var(--accent-quiet)] text-[var(--text-primary)] flex items-center justify-center text-xl font-bold shrink-0">
              {getInitials(unified.displayName)}
            </div>
          )}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight truncate">{unified.displayName}</h1>
              <span className="px-2 py-0.5 text-2xs font-bold  rounded-full bg-[var(--accent-quiet)] text-[var(--text-primary)] border border-[var(--accent)]/40">
                {badgeLabel}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1 text-xs text-[var(--text-muted)]">
              <span>{t("combinedFrom")}:</span>
              {memberProfiles.map((m) => {
                const isGL = m.provider === "gitlab";
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => selectOnlyProfile(m.id)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-medium border cursor-pointer transition-colors ${
                      isGL
                        ?"border-[var(--provider-gitlab)]/40 bg-[var(--provider-gitlab)]/10 text-[var(--provider-gitlab)] hover:bg-[var(--provider-gitlab)]/20"
                        : "border-[var(--accent-solid)]/40 bg-[var(--accent-solid)]/10 text-[var(--accent)] hover:bg-[var(--accent-solid-hover)]/20"
                    }`}
                  >
                    <span className="text-2xs font-bold  opacity-80">
                      {isGL ?"GL" :"GH"}
                    </span>
                    <span>@{m.login}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setWrappedOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-medium bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:bg-[var(--accent-solid-hover)] cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {t("wrappedBtn")}
          </button>
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={anySyncing}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-elevated)] hover:border-[var(--text-muted)] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${anySyncing ?"animate-spin" :""}`} />
            {t("syncAll")}
          </button>
          <button
            type="button"
            onClick={() => void deleteUnifiedProfile(unified.id)}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-medium border border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--stat-del)] hover:border-[var(--stat-del)]/60 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {t("remove")}
          </button>
        </div>
      </div>

      {/* 5 KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: t("publicRepos"), value: formatCount(combinedStats.publicRepos) },
          { label: t("totalStars"), value: formatCount(combinedStats.totalStars) },
          { label: t("followersFollowing").split(" / ")[0], value: formatCount(combinedStats.followers) },
          { label: t("recentCommitsGithub").replace(/\s*\(GitHub\)/i, ""), value: formatCount(combinedStats.recentCommits) },
          { label: t("localTrackedCommits"), value: formatCount(combinedStats.localCommits) },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3"
          >
            <div className="text-2xs text-[var(--text-muted)] truncate">{kpi.label}</div>
            <div className="text-xl font-bold mt-0.5 tabular-nums">{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Combined Activity + Year Pills + Heatmap + ECharts */}
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold">{t("recentActivity")}</h2>
            <span className="px-2 py-0.5 rounded-full text-2xs font-medium bg-[var(--accent-solid)]/20 text-[var(--stat-add)] border border-[var(--accent-solid)]/40 tabular-nums">
              {plural("contributionsCountPlural", combinedTotalCommits)}
            </span>
            {loadingYear && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 text-2xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1">
                <Flame className="w-3 h-3 text-[var(--stat-warn)]" />
                {t("currentStreakLabel")}: <strong className="text-[var(--text-primary)]">{contributionStats.currentStreak}d</strong>
              </span>
              <span>•</span>
              <span>
                {t("longestStreakLabel")}: <strong className="text-[var(--text-primary)]">{contributionStats.longestStreak}d</strong>
              </span>
            </div>
            <div className="flex items-center gap-1">
              {(["all", currentYear, currentYear - 1, currentYear - 2] as const).map((yr) => {
                const active = selectedYear === yr;
                return (
                  <button
                    key={String(yr)}
                    type="button"
                    onClick={() => {
                      setSelectedYear(yr);
                      setSelectedDay(null);
                    }}
                    className={`px-2 py-0.5 text-2xs rounded-full border cursor-pointer ${
                      active
                        ?"border-[var(--accent-solid)] bg-[var(--accent-solid)]/20 text-[var(--accent)] font-medium"
                        : "border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)] min-w-7 min-h-7 inline-flex items-center justify-center"
                    }`}
                  >
                    {yr === "all" ? t("allYears") : yr}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 365-day green heatmap */}
        <div className="overflow-x-auto pb-1">
          <div
            ref={heatRef}
            role="group"
            aria-label={t("contributionHeatmapLabel")}
            onKeyDown={handleHeatKeyDown}
            className="inline-flex gap-[3px]"
            data-testid="unified-contribution-heatmap"
          >
            {contributionStats.weeks.map((week, wIdx) => (
              <div key={wIdx} className="flex flex-col gap-[3px]">
                {week.map((cell, dIdx) =>
                  cell ? (
                    <button
                      key={cell.date}
                      type="button"
                      data-heat-cell={cell.date}
                      aria-label={`${cell.date}: ${plural("commitsCountPlural", cell.commits)}`}
                      tabIndex={cell.date === (focusedHeatDate ?? contributionStats.weeks.flat().find(Boolean)?.date) ? 0 : -1}
                      onFocus={() => setFocusedHeatDate(cell.date)}
                      onClick={() => setSelectedDay((prev) => (prev === cell.date ? null : cell.date))}
                      className={`w-[11px] h-[11px] rounded-[2px] cursor-pointer transition-transform hover:scale-125 ${
                        selectedDay === cell.date ?"ring-1 ring-[var(--accent)]" :""
                      }`}
                      style={{
                        backgroundColor: heatCellColor(
                          cell.commits,
                          contributionStats.maxCommits
                        ),
                      }}
                    />
                  ) : (
                    <div key={`${wIdx}-${dIdx}`} className="w-[11px] h-[11px]" />
                  )
                )}
              </div>
            ))}
          </div>
        </div>

        {/* ECharts daily bar chart */}
        {combinedActivity.length > 0 ? (
          <div className="space-y-1">
            {selectedDay && (
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <span>{selectedDay}</span>
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="text-[var(--accent)] hover:underline cursor-pointer"
                >
                  {t("clearFilter")}
                </button>
              </div>
            )}
            <EChartBox
              option={activityOption}
              className="w-full h-44"
              onClick={(params: unknown) => {
                const p = params as { name?: string };
                if (p?.name) {
                  setSelectedDay((prev) => (prev === p.name ? null : p.name ?? null));
                }
              }}
            />
          </div>
        ) : (
          <div className="text-xs text-[var(--text-muted)] py-6 text-center">
            {t("noRecentActivity")}
          </div>
        )}
      </div>

      {/* Combined Languages + Repos grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Languages column: split into Year + All repos */}
        <div className="space-y-4">
          {selectedYear !=="all" && (
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-3">
              <h2 className="text-sm font-semibold">
                {t("languages")} ({selectedYear})
              </h2>
              {yearLanguages && yearLanguages.items.length > 0 ? (
                <>
                  <div className="h-2.5 rounded-full overflow-hidden flex bg-[var(--bg-elevated)]">
                    {yearLanguages.items.slice(0, 8).map((l) => (
                      <div
                        key={l.language}
                        title={`${l.language}: ${l.percentage}%`}
                        style={{ width: `${l.percentage}%`, backgroundColor: l.color }}
                      />
                    ))}
                  </div>
                  <div className="space-y-1">
                    {yearLanguages.items.slice(0, 8).map((l) => (
                      <div key={l.language} className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: l.color }}
                          />
                          <span className="truncate">{l.language}</span>
                        </span>
                        <span className="text-[var(--text-muted)] tabular-nums shrink-0">
                          {l.percentage}% ({formatCount(l.count)})
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="text-xs text-[var(--text-muted)]">{t("noLanguages")}</div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-3">
            <h2 className="text-sm font-semibold">
              {t("languages")} ({t("allReposLabel")})
            </h2>
            {allRepoLanguages.items.length > 0 ? (
              <>
                <div className="h-2.5 rounded-full overflow-hidden flex bg-[var(--bg-elevated)]">
                  {allRepoLanguages.items.slice(0, 8).map((l) => (
                    <div
                      key={l.language}
                      title={`${l.language}: ${l.percentage}%`}
                      style={{ width: `${l.percentage}%`, backgroundColor: l.color }}
                    />
                  ))}
                </div>
                <div className="space-y-1">
                  {allRepoLanguages.items.slice(0, 8).map((l) => (
                    <div key={l.language} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: l.color }}
                        />
                        <span className="truncate">{l.language}</span>
                      </span>
                      <span className="text-[var(--text-muted)] tabular-nums shrink-0">
                        {l.percentage}% ({l.count})
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="text-xs text-[var(--text-muted)]">{t("noLanguages")}</div>
            )}
          </div>
        </div>

        {/* Combined Repositories list */}
        <div className="lg:col-span-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {t("repositories")} ({filteredRepos.length})
            </h2>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={repoFilter}
                onChange={(e) => setRepoFilter(e.target.value)}
                placeholder={t("filterReposPlaceholder")}
                className="text-xs pl-8 pr-2 py-1 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-default)] text-[var(--text-primary)] w-52"
              />
            </div>
          </div>

          {filteredRepos.length === 0 ? (
            <div className="text-xs text-[var(--text-muted)] py-8 text-center">
              {t("noReposFound")}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-default)] max-h-[520px] overflow-y-auto pr-1">
              {filteredRepos.map((r) => {
                const isGL = r.provider ==="gitlab";
                const isTracking = trackingUrl === r.cloneUrl;
                return (
                  <div
                    key={`${r.provider}:${r.fullName || r.repoName}`}
                    className="py-2 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1">
                        <span
                          className={`px-1 py-0.5 text-2xs font-bold  rounded shrink-0 border ${
                            isGL
                              ?"bg-[var(--provider-gitlab)]/20 text-[var(--provider-gitlab)] border-[var(--provider-gitlab)]/40"
                              : "bg-[var(--accent-solid)]/20 text-[var(--accent)] border-[var(--accent-solid)]/40"
                          }`}
                        >
                          {isGL ? "GL" : "GH"}
                        </span>
                        <button
                          type="button"
                          onClick={() => r.htmlUrl && openExternalUrl(r.htmlUrl)}
                          className="text-xs font-semibold text-[var(--accent)] hover:underline truncate cursor-pointer"
                        >
                          {r.fullName || r.repoName}
                        </button>
                        {r.isPrivate && (
                          <span className="inline-flex items-center gap-0.5 text-2xs px-1 py-0.5 rounded-full border border-[var(--border-default)] text-[var(--text-muted)]">
                            <Lock className="w-2.5 h-2.5" /> {t("privateBadge")}
                          </span>
                        )}
                        {r.isFork && (
                          <span className="text-2xs px-1 py-0.5 rounded-full border border-[var(--border-default)] text-[var(--text-muted)]">
                            {t("forkBadge")}
                          </span>
                        )}
                      </div>
                      {r.description && (
                        <p className="text-2xs text-[var(--text-muted)] line-clamp-1">
                          {r.description}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 text-2xs text-[var(--text-muted)]">
                        {r.language && <span>{r.language}</span>}
                        <span className="inline-flex items-center gap-1">
                          <Star className="w-3 h-3" /> {formatCount(r.stars)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <GitFork className="w-3 h-3" /> {formatCount(r.forks)}
                        </span>
                        <span>
                          {t("pushedLabel")} {formatPushed(r.pushedAt)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isTracking}
                      onClick={() => void handleTrackRepo(r)}
                      className={`shrink-0 inline-flex items-center gap-1 text-2xs px-2 py-1 rounded-md border cursor-pointer disabled:opacity-50 ${
                        r.trackedRepoId
                          ?"border-[var(--accent-solid)]/50 bg-[var(--accent-solid)]/15 text-[var(--stat-add)]"
                          : "border-[var(--border-default)] bg-[var(--bg-elevated)] hover:border-[var(--accent)]"
                      }`}
                    >
                      {isTracking ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : r.trackedRepoId ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <Download className="w-3 h-3" />
                      )}
                      {r.trackedRepoId
                        ? `${t("tracked")} (${formatCount(r.localCommits)})`
                        : isTracking
                        ? t("trackingBtn")
                        : t("track")}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {wrappedOpen && (
        <Suspense fallback={null}>
          <WrappedModal
            open={wrappedOpen}
            onClose={() => setWrappedOpen(false)}
            profile={syntheticProfile}
            year={wrappedYear}
            activity={combinedActivity}
            repos={combinedRepos}
            topRepos={activeYearPayload?.topRepos}
            totalContributions={combinedTotalCommits}
            longestStreak={contributionStats.longestStreak}
            languages={wrappedLanguages}
          />
        </Suspense>
      )}
    </div>
  );
}
