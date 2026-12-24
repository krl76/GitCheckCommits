import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FolderDown,
  GitCommit,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Sparkles,
  Star,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { api } from "../../api/client";
import type {
  GitHubProfile,
  GitHubProfileActivity,
  GitHubProfileRepo,
  YearRepoContribution,
} from "../../api/types";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { categoryColor, chartTokens } from "../../utils/tokens";
import { formatCount, getInitials } from "../../utils/format";
import { formatExportError } from "../../utils/exportPng";
import { Modal } from "./Modal";

interface WrappedModalProps {
  open: boolean;
  onClose: () => void;
  profile: GitHubProfile;
  year: number;
  prevYear?: number;
  prevYearTotal?: number | null;
  activity: GitHubProfileActivity[];
  repos: GitHubProfileRepo[];
  topRepos?: YearRepoContribution[];
  totalContributions: number;
  longestStreak: number;
  languages: Array<{ language: string; percentage: number; color: string }>;
}

type SlideIndex = 0 | 1 | 2 | 3;

const SLIDE_SLUGS: Record<SlideIndex, string> = {
  0: "overview",
  1: "rhythm",
  2: "projects",
  3: "milestones",
};

const DAY_MS = 86_400_000;
function formatDayUTC(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function formatPeakDate(dayBucket: string, locale = "en-US"): string {
  const [y, m, d] = dayBucket.split("-").map(Number);
  if (!y || !m || !d) return dayBucket;
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function formatStreakPeriod(
  startMs: number | null,
  endMs: number | null,
  locale = "en-US"
): string {
  if (startMs === null || endMs === null) return "";
  const startDate = new Date(startMs);
  const endDate = new Date(endMs);
  if (startMs === endMs) {
    return new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(startDate);
  }
  const sameYear = startDate.getUTCFullYear() === endDate.getUTCFullYear();
  const startStr = new Intl.DateTimeFormat(
    locale,
    sameYear
      ? { day: "numeric", month: "short", timeZone: "UTC" }
      : { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }
  ).format(startDate);
  const endStr = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(endDate);
  return `${startStr} – ${endStr}`;
}

/* Heat cells are plain DOM nodes, so the themed custom properties resolve in place. */
function heatmapColor(commits: number, maxCommits: number): string {
  if (commits <= 0) return "var(--heat-0)";
  if (maxCommits <= 4) {
    if (commits === 1) return "var(--heat-1)";
    if (commits === 2) return "var(--heat-2)";
    if (commits === 3) return "var(--heat-3)";
    return "var(--heat-4)";
  }
  const ratio = commits / maxCommits;
  if (ratio <= 0.25) return "var(--heat-1)";
  if (ratio <= 0.5) return "var(--heat-2)";
  if (ratio <= 0.75) return "var(--heat-3)";
  return "var(--heat-4)";
}

function waitForPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to load rendered slide image"));
    img.src = src;
  });
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const formatDayCount = (value: number) => `${value}d`;
const formatPercentValue = (value: number) => `${value}%`;

/*
  The counters kept the animated value in state, so every animation frame
  re-rendered this whole modal — ~40 renders per counter, four counters per
  slide. The value is written straight into the text node through a ref, so
  the count-up no longer touches React at all. `format` must be stable
  (module-level) so the effect does not restart on every render.
*/
function useCountUpText(
  target: number,
  resetKey: string,
  enabled: boolean,
  format: (value: number) => string,
  duration = 650
): { ref: RefObject<HTMLSpanElement | null>; initialText: string } {
  const ref = useRef<HTMLSpanElement>(null);
  const animate = enabled && !prefersReducedMotion() && target !== 0;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!animate) {
      el.textContent = format(target);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    el.textContent = format(0);

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = format(Math.round(target * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        el.textContent = format(target);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, resetKey, animate, duration, format]);

  return { ref, initialText: animate ? format(0) : format(target) };
}

export function WrappedModal({
  open,
  onClose,
  profile,
  year,
  prevYear,
  prevYearTotal,
  activity,
  repos,
  topRepos,
  totalContributions,
  longestStreak,
  languages,
}: WrappedModalProps) {
  const t = useT();
  const { setToast } = useAppStore();
  const language = useAppStore((s) => s.settings.language);
  const locale = language || "en";
  const posterRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [exportMode, setExportMode] = useState<"single" | "all" | null>(null);
  const exporting = exportMode !== null;
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(null);
  const [slideIndex, setSlideIndex] = useState<SlideIndex>(0);
  const [slideDir, setSlideDir] = useState<"left" | "right">("right");
  const [hidePrivate, setHidePrivate] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
    setAvatarDataUrl(null);
    if (!open || !profile.avatarUrl) return;
    if (typeof api.fetchImageDataURL !== "function") return;
    let cancelled = false;
    void api
      .fetchImageDataURL(profile.avatarUrl)
      .then((dataUrl) => {
        if (!cancelled && dataUrl) setAvatarDataUrl(dataUrl);
      })
      .catch(() => {
        // Fall back silently to remote avatarUrl
      });
    return () => {
      cancelled = true;
    };
  }, [open, profile.avatarUrl]);

  const avatarSrc = avatarDataUrl || profile.avatarUrl;

  const goToSlide = (next: SlideIndex, explicitDir?: "left" | "right") => {
    if (exporting || next === slideIndex) return;
    setSlideDir(explicitDir ?? (next > slideIndex ? "right" : "left"));
    setSlideIndex(next);
  };

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setExportMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [exportMenuOpen]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (exporting) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSlideDir("left");
        setSlideIndex((prev) => (((prev + 3) % 4) as SlideIndex));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setSlideDir("right");
        setSlideIndex((prev) => (((prev + 1) % 4) as SlideIndex));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, exporting]);

  const peakDay = useMemo(() => {
    let bestDay = "";
    let bestCount = 0;
    for (const a of activity) {
      if (a.commits > bestCount) {
        bestCount = a.commits;
        bestDay = a.dayBucket;
      }
    }
    return bestDay ? { date: bestDay, commits: bestCount } : null;
  }, [activity]);

  const yearStats = useMemo(() => {
    const byDay = new Map<string, number>();
    const byMonth = new Array<number>(12).fill(0);
    const byWeekday = new Map<number, number>();
    let weekendCommits = 0;
    let weekdayCommits = 0;
    let maxDayCommits = 0;

    for (const a of activity) {
      const commits = a.commits;
      const nextDay = (byDay.get(a.dayBucket) ?? 0) + commits;
      byDay.set(a.dayBucket, nextDay);
      if (nextDay > maxDayCommits) maxDayCommits = nextDay;
      if (commits <= 0) continue;
      const [y, m, d] = a.dayBucket.split("-").map(Number);
      if (!y || !m || !d) continue;
      const monthIdx = m - 1;
      if (monthIdx >= 0 && monthIdx < 12) {
        byMonth[monthIdx] += commits;
      }
      const dow = new Date(Date.UTC(y, monthIdx, d)).getUTCDay();
      byWeekday.set(dow, (byWeekday.get(dow) ?? 0) + commits);
      if (dow === 0 || dow === 6) weekendCommits += commits;
      else weekdayCommits += commits;
    }

    let activeDays = 0;
    const activeDayTimestamps: number[] = [];
    for (const [day, c] of byDay.entries()) {
      if (c > 0) {
        activeDays += 1;
        const [y, m, d] = day.split("-").map(Number);
        if (y && m && d) activeDayTimestamps.push(Date.UTC(y, m - 1, d));
      }
    }
    activeDayTimestamps.sort((a, b) => a - b);

    // Longest break (consecutive 0-commit days between first and last active day)
    // and exact start/end dates of the longest streak.
    let longestBreak = 0;
    let longestStreakLen = 0;
    let longestStreakStartMs: number | null = null;
    let longestStreakEndMs: number | null = null;
    let runLen = 0;
    let runStartMs = 0;
    for (let i = 0; i < activeDayTimestamps.length; i++) {
      const ms = activeDayTimestamps[i];
      if (i > 0) {
        const gapDays = Math.round((ms - activeDayTimestamps[i - 1]) / DAY_MS) - 1;
        if (gapDays > longestBreak) longestBreak = gapDays;
      }
      if (i > 0 && Math.round((ms - activeDayTimestamps[i - 1]) / DAY_MS) === 1) {
        runLen += 1;
      } else {
        runLen = 1;
        runStartMs = ms;
      }
      if (runLen > longestStreakLen) {
        longestStreakLen = runLen;
        longestStreakStartMs = runStartMs;
        longestStreakEndMs = ms;
      }
    }
    const longestStreakPeriod = formatStreakPeriod(
      longestStreakStartMs,
      longestStreakEndMs,
      locale
    );

    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const daysInYear = isLeap ? 366 : 365;
    const consistencyPct = Math.round((activeDays / daysInYear) * 100);

    let bestMonthIdx: number | null = null;
    let bestMonthCommits = 0;
    for (let i = 0; i < 12; i++) {
      if (byMonth[i] > bestMonthCommits) {
        bestMonthCommits = byMonth[i];
        bestMonthIdx = i;
      }
    }
    const bestMonthLabel =
      bestMonthIdx !== null
        ? `${new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(
            new Date(Date.UTC(year, bestMonthIdx, 1))
          )} · ${formatCount(bestMonthCommits)}`
        : "—";

    const months = byMonth.map((commits, idx) => ({
      idx,
      label: new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(
        new Date(Date.UTC(year, idx, 1))
      ),
      commits,
      isPeak: idx === bestMonthIdx && bestMonthCommits > 0,
    }));

    let bestDow: number | null = null;
    let bestDowCommits = 0;
    for (const [dow, count] of byWeekday.entries()) {
      if (count > bestDowCommits) {
        bestDowCommits = count;
        bestDow = dow;
      }
    }
    // 2023-01-01 was a Sunday (UTC day 0)
    const favoriteWeekday =
      bestDow !== null
        ? new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(
            new Date(Date.UTC(2023, 0, 1 + bestDow))
          )
        : "—";

    const avgActiveDay = Math.round(totalContributions / Math.max(1, activeDays));
    const splitTotal = weekendCommits + weekdayCommits;
    const weekendPct = splitTotal > 0 ? Math.round((weekendCommits / splitTotal) * 100) : 0;
    const weekdayPct = splitTotal > 0 ? 100 - weekendPct : 0;

    // Build full-year Sunday-aligned 53-week heatmap grid
    const yearStartMs = Date.UTC(year, 0, 1);
    const yearEndMs = Date.UTC(year, 11, 31);
    const startDow = new Date(yearStartMs).getUTCDay();
    const gridStartMs = yearStartMs - startDow * DAY_MS;
    const endDow = new Date(yearEndMs).getUTCDay();
    const gridEndMs = yearEndMs + (6 - endDow) * DAY_MS;

    const heatmapWeeks: Array<Array<{ date: string; commits: number; inYear: boolean }>> = [];
    let currentWeek: Array<{ date: string; commits: number; inYear: boolean }> = [];
    for (let ms = gridStartMs; ms <= gridEndMs; ms += DAY_MS) {
      const date = formatDayUTC(ms);
      const inYear = ms >= yearStartMs && ms <= yearEndMs;
      currentWeek.push({
        date,
        commits: inYear ? (byDay.get(date) ?? 0) : 0,
        inYear,
      });
      if (currentWeek.length === 7) {
        heatmapWeeks.push(currentWeek);
        currentWeek = [];
      }
    }
    if (currentWeek.length > 0) {
      heatmapWeeks.push(currentWeek);
    }

    return {
      activeDays,
      daysInYear,
      consistencyPct,
      bestMonthLabel,
      bestMonthCommits,
      months,
      favoriteWeekday,
      avgActiveDay,
      weekendPct,
      weekdayPct,
      weekendCommits,
      weekdayCommits,
      longestBreak,
      longestStreakPeriod,
      maxDayCommits,
      heatmapWeeks,
    };
  }, [activity, year, locale, totalContributions]);

  const effectiveLanguages = useMemo(() => {
    const hasYearCommits = Boolean(topRepos && topRepos.some((r) => r.commits > 0));
    if (hasYearCommits && topRepos) {
      const repoLangMap = new Map<string, string>();
      for (const r of repos) {
        const lang = r.language?.trim();
        if (!lang) continue;
        if (r.fullName) repoLangMap.set(r.fullName.toLowerCase(), lang);
        if (r.repoName && !repoLangMap.has(r.repoName.toLowerCase())) {
          repoLangMap.set(r.repoName.toLowerCase(), lang);
        }
      }

      const counts = new Map<string, number>();
      let totalMappedCommits = 0;
      for (const r of topRepos) {
        if (r.commits <= 0) continue;
        const lang = r.language?.trim() || repoLangMap.get(r.fullName.toLowerCase()) || "";
        if (!lang) continue;
        counts.set(lang, (counts.get(lang) ?? 0) + r.commits);
        totalMappedCommits += r.commits;
      }

      if (totalMappedCommits > 0) {
        return Array.from(counts.entries())
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .map(([language, commits], idx) => ({
            language,
            percentage: Math.round((commits / totalMappedCommits) * 1000) / 10,
            color: categoryColor(idx),
          }));
      }
    }
    return languages;
  }, [topRepos, repos, languages]);

  const top3Languages = useMemo(() => effectiveLanguages.slice(0, 3), [effectiveLanguages]);
  const top6Languages = useMemo(() => effectiveLanguages.slice(0, 6), [effectiveLanguages]);

  const rankedRepos = useMemo(() => {
    if (topRepos && topRepos.length > 0) {
      const denom = Math.max(
        1,
        totalContributions || topRepos.reduce((sum, r) => sum + r.commits, 0)
      );
      return [...topRepos]
        .sort((a, b) => b.commits - a.commits)
        .map((r) => ({
          key: r.fullName,
          name: r.fullName,
          rawCount: r.commits,
          metric: formatCount(r.commits),
          sharePct: Math.min(100, Math.round((r.commits / denom) * 1000) / 10),
          isPrivate: r.isPrivate,
          isStars: false,
        }));
    }
    const maxStars = Math.max(1, ...repos.map((r) => r.stars));
    return [...repos]
      .sort((a, b) => b.stars - a.stars || b.forks - a.forks)
      .map((r) => ({
        key: r.fullName || r.repoName,
        name: r.fullName || r.repoName,
        rawCount: r.stars,
        metric: formatCount(r.stars),
        sharePct: Math.min(100, Math.round((r.stars / maxStars) * 1000) / 10),
        isPrivate: r.isPrivate,
        isStars: true,
      }));
  }, [topRepos, repos, totalContributions]);

  const displayName = profile.displayName || profile.login;

  const maskRepos = (list: typeof rankedRepos) => {
    let privateIdx = 0;
    return list.map((r) => {
      if (hidePrivate && r.isPrivate) {
        privateIdx += 1;
        return { ...r, displayName: `${t("privateRepoLabel")} #${privateIdx}` };
      }
      return { ...r, displayName: r.name };
    });
  };

  const top3Repos = useMemo(() => maskRepos(rankedRepos.slice(0, 3)), [rankedRepos, hidePrivate, t]);
  const top10Repos = useMemo(() => maskRepos(rankedRepos.slice(0, 10)), [rankedRepos, hidePrivate, t]);

  const slideLabels: Record<SlideIndex, string> = {
    0: t("wrappedSlideOverview"),
    1: t("wrappedSlideRhythm"),
    2: t("wrappedSlideProjects"),
    3: t("wrappedSlideCompare"),
  };

  const comparison = useMemo(() => {
    if (prevYearTotal == null) return null;
    const diff = totalContributions - prevYearTotal;
    const pct =
      prevYearTotal > 0
        ? Math.round((diff / prevYearTotal) * 100)
        : totalContributions > 0
          ? 100
          : 0;
    return { diff, pct, isPositive: diff >= 0 };
  }, [prevYearTotal, totalContributions]);

  const animEnabled = open && !exporting;
  const countResetKey = `${year}-${slideIndex}-${open}`;
  const animTotalContributions = useCountUpText(
    totalContributions,
    countResetKey,
    animEnabled && (slideIndex === 0 || slideIndex === 3),
    formatCount
  );
  const animPeakCommits = useCountUpText(
    peakDay?.commits ?? 0,
    countResetKey,
    animEnabled && slideIndex === 0,
    formatCount
  );
  const animLongestStreak = useCountUpText(
    longestStreak,
    countResetKey,
    animEnabled && slideIndex === 0,
    formatDayCount
  );
  const animComparisonPct = useCountUpText(
    comparison?.pct ?? 0,
    countResetKey,
    animEnabled && slideIndex === 3,
    formatPercentValue
  );

  if (!open) return null;

  const captureSlidePng = async (): Promise<string> => {
    if (!posterRef.current) throw new Error("Poster canvas not ready");
    // html-to-image is ~292 kB: load it only when a PNG is actually requested.
    const { toPng } = await import("html-to-image");
    return toPng(posterRef.current, {
      width: 1200,
      height: 675,
      canvasWidth: 2400,
      canvasHeight: 1350,
      pixelRatio: 2,
      backgroundColor: chartTokens().bgCanvas,
      skipFonts: true,
      style: {
        transform: "none",
        margin: "0",
        maxWidth: "none",
        width: "1200px",
        height: "675px",
      },
      onImageErrorHandler: () => true,
    });
  };

  const captureAllSlides = async () => {
    const originalIndex = slideIndex;
    const captured: Array<{ fileName: string; dataUrl: string }> = [];
    try {
      for (const idx of [0, 1, 2, 3] as SlideIndex[]) {
        setSlideIndex(idx);
        await waitForPaint();
        const dataUrl = await captureSlidePng();
        captured.push({
          fileName: `${profile.login}-wrapped-${year}-${SLIDE_SLUGS[idx]}.png`,
          dataUrl,
        });
      }
      return captured;
    } finally {
      setSlideIndex(originalIndex);
      await waitForPaint();
    }
  };

  const handleExportPng = async () => {
    if (!posterRef.current || exporting) return;
    setExportMode("single");
    setExportMenuOpen(false);
    try {
      await waitForPaint();
      const dataUrl = await captureSlidePng();
      const slug = SLIDE_SLUGS[slideIndex];
      const path = await api.savePNGFile(`${profile.login}-wrapped-${year}-${slug}.png`, dataUrl);
      if (path) setToast(`${t("savedTo")} ${path}`);
    } catch (err) {
      setToast(formatExportError(err));
    } finally {
      setExportMode(null);
    }
  };

  const handleExportCollage = async () => {
    if (!posterRef.current || exporting) return;
    setExportMode("all");
    setExportMenuOpen(false);
    try {
      await waitForPaint();
      const slides = await captureAllSlides();
      const images = await Promise.all(slides.map((s) => loadImage(s.dataUrl)));
      const pad = 40;
      const slideW = 2400;
      const slideH = 1350;
      const canvas = document.createElement("canvas");
      canvas.width = slideW + pad * 2;
      canvas.height = slideH * images.length + pad * (images.length + 1);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Unable to create 2D canvas context");
      ctx.fillStyle = chartTokens().bgCanvas;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      images.forEach((img, idx) => {
        ctx.drawImage(img, pad, pad + idx * (slideH + pad), slideW, slideH);
      });
      const collageUrl = canvas.toDataURL("image/png");
      const path = await api.savePNGFile(`${profile.login}-wrapped-${year}-collage.png`, collageUrl);
      if (path) setToast(`${t("savedTo")} ${path}`);
    } catch (err) {
      setToast(formatExportError(err));
    } finally {
      setExportMode(null);
    }
  };

  const handleExportAllFolder = async () => {
    if (!posterRef.current || exporting) return;
    setExportMode("all");
    setExportMenuOpen(false);
    try {
      await waitForPaint();
      const slides = await captureAllSlides();
      const dir = await api.savePNGsToFolder(slides);
      if (dir) setToast(`${t("savedTo")} ${dir}`);
    } catch (err) {
      setToast(formatExportError(err));
    } finally {
      setExportMode(null);
    }
  };

  const compactHeader = (title: string) => (
    <div
      className="flex items-center justify-between gap-6 wrapped-pop"
      style={{ animationDelay:"60ms" }}
    >
      <div className="flex items-center gap-4 min-w-0">
        {avatarSrc && !avatarFailed ? (
          <img
            src={avatarSrc}
            alt={displayName}
            onError={() => setAvatarFailed(true)}
            className="w-14 h-14 rounded-full border-2 border-[var(--border-strong)] object-cover shrink-0 shadow-lg"
          />
        ) : (
          <div className="w-14 h-14 rounded-full border-2 border-[var(--border-strong)] bg-[var(--accent-solid)]/30 text-[var(--accent)] flex items-center justify-center text-lg font-bold shrink-0">
            {getInitials(displayName)}
          </div>
        )}
        <div className="min-w-0">
          <div className="text-xs  tracking-[0.2em] text-[var(--accent)] font-semibold">
            {title}
          </div>
          <div className="flex items-baseline gap-2 mt-0.5 min-w-0">
            <span className="text-2xl font-bold tracking-tight truncate">{displayName}</span>
            <span className="text-base text-[var(--text-muted)] font-mono shrink-0">@{profile.login}</span>
          </div>
        </div>
      </div>

      <div className="text-4xl font-black tracking-tighter leading-none shrink-0 px-4 py-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--accent)]">
        {year}
      </div>
    </div>
  );

  const isGitLab = profile.provider === "gitlab";
  const providerLabel = isGitLab ? "GitLab" : "GitHub";
  const footerUrl = profile.htmlUrl
    ? profile.htmlUrl.replace(/^https?:\/\//, "")
    : `github.com/${profile.login}`;

  const footer = (
    <div className="flex items-center justify-between gap-4 text-xs text-[var(--text-muted)] font-mono">
      <span className="whitespace-nowrap shrink-0">{t("generatedWith")}</span>
      <span className="whitespace-nowrap shrink-0">{footerUrl}</span>
    </div>
  );

  return (
    <Modal open={open} onClose={onClose} overlayClassName="bg-black/75" title={`${providerLabel} ${t("wrappedBtn")} ${year}`} panelClassName="max-w-[1000px]">
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[1000px] rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-4 space-y-3 shadow-2xl"
      >
        {/* Top bar controls (outside exported canvas) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold">
              {providerLabel} {t("wrappedBtn")} {year}
            </h2>
          </div>

          {/* Slide navigation */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={exporting}
              onClick={() => goToSlide((((slideIndex + 3) % 4) as SlideIndex),"left")}
              aria-label={t("previousSlide")}
              className="p-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-elevated)] hover:border-[var(--accent)] disabled:opacity-50 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1 px-2">
              {([0, 1, 2, 3] as SlideIndex[]).map((idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={exporting}
                  onClick={() => goToSlide(idx)}
                  aria-label={slideLabels[idx]}
                  className={`h-2 rounded-full transition-[width,background-color] disabled:opacity-50 cursor-pointer ${
                    slideIndex === idx
                      ?"w-6 bg-[var(--accent)]"
                      :"w-2 bg-[var(--border-default)] hover:bg-[var(--text-muted)]"
                  }`}
                />
              ))}
            </div>

            <span className="text-xs font-medium text-[var(--text-muted)] min-w-[92px] text-center">
              {slideLabels[slideIndex]}
            </span>

            <button
              type="button"
              disabled={exporting}
              onClick={() => goToSlide((((slideIndex + 1) % 4) as SlideIndex), "right")}
              aria-label={t("nextSlide")}
              className="p-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-elevated)] hover:border-[var(--accent)] disabled:opacity-50 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHidePrivate((v) => !v)}
              aria-pressed={hidePrivate}
              className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-md border cursor-pointer ${
                hidePrivate
                  ?"border-[var(--accent)]/60 bg-[var(--accent-quiet)] text-[var(--accent)]"
                  : "border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] min-w-7 min-h-7 inline-flex items-center justify-center"
              }`}
            >
              {hidePrivate ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {t("hidePrivateRepos")}
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportPng()}
              className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1 rounded-md bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:bg-[var(--accent-solid-hover)] disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {exportMode === "single" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5" />
              )}
              {t("exportPng")}
            </button>

            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                disabled={exporting}
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                onClick={() => setExportMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {exportMode === "all" ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {t("exportingAll")}
                  </>
                ) : (
                  <>
                    <Layers className="w-3.5 h-3.5" />
                    <ChevronDown className="w-3 h-3" />
                  </>
                )}
              </button>

              {exportMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1 w-44 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xl py-1 z-20"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleExportCollage()}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-left hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    <span>{t("exportCollage")}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleExportAllFolder()}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-left hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <FolderDown className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    <span>{t("exportAllFolder")}</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t("close")}
              className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Responsive preview container scaling 1200x675 card */}
        <div className="overflow-x-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] flex justify-center">
          <div className="relative overflow-hidden" style={{ width: 960, height: 540 }}>
            <div
              ref={posterRef}
              data-testid="wrapped-poster-canvas"
              data-slide={SLIDE_SLUGS[slideIndex]}
              className={`relative overflow-hidden flex flex-col justify-between text-[var(--text-primary)] select-none ${
                exporting ?"wrapped-exporting" :""
              }`}
              style={{
                width: 1200,
                height: 675,
                transform: "scale(0.8)",
                transformOrigin: "top left",
                background: "var(--bg-canvas)",
                padding: "44px 60px",
              }}
            >
              <div
                key={slideIndex}
                className={`relative z-10 flex flex-col justify-between flex-1 min-h-0 ${
                  exporting
                    ?""
                    : slideDir ==="right"
                      ?"wrapped-slide-in-right"
                      : "wrapped-slide-in-left"
                }`}
              >
              {slideIndex === 0 && (
                <>
                  {/* Top Header */}
                  <div
                    className="flex items-center justify-between gap-6 wrapped-pop"
                    style={{ animationDelay:"60ms" }}
                  >
                    <div className="flex items-center gap-6 min-w-0">
                      {avatarSrc && !avatarFailed ? (
                        <img
                          src={avatarSrc}
                          alt={displayName}
                          onError={() => setAvatarFailed(true)}
                          className="w-24 h-24 rounded-full border-2 border-[var(--border-strong)] object-cover shrink-0 shadow-xl"
                        />
                      ) : (
                        <div className="w-24 h-24 rounded-full border-2 border-[var(--border-strong)] bg-[var(--accent-solid)]/30 text-[var(--accent)] flex items-center justify-center text-3xl font-bold shrink-0">
                          {getInitials(displayName)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-sm  tracking-[0.22em] text-[var(--accent)] font-semibold">
                          {providerLabel.toUpperCase()} {t("wrappedSubtitle")}
                        </div>
                        <div className="text-4xl font-bold tracking-tight truncate mt-1">
                          {displayName}
                        </div>
                        <div className="text-xl text-[var(--text-secondary)] font-mono mt-0.5">
                          @{profile.login}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-7xl font-black tracking-tighter leading-none text-[var(--accent)]">
                        {year}
                      </div>
                    </div>
                  </div>

                  {/* Center Metrics */}
                  <div className="grid grid-cols-3 gap-6">
                    <div
                      className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] backdrop-blur-sm p-6 min-w-0 wrapped-pop"
                      style={{ animationDelay:"120ms" }}
                    >
                      <div className="text-xs  tracking-[0.18em] text-[var(--text-secondary)]">
                        {t("totalContributions")}
                      </div>
                      <div
                        className="font-bold font-mono mt-2 text-[var(--stat-add)] whitespace-nowrap leading-tight pb-1 pr-1 tabular-nums"
                        style={{ fontSize:"44px" }}
                      >
                        <span ref={animTotalContributions.ref}>{animTotalContributions.initialText}</span>
                      </div>
                      {top3Repos[0] && (
                        <div
                          className="text-sm text-[var(--text-secondary)] mt-1 truncate font-mono"
                          title={`${top3Repos[0].displayName} · ${top3Repos[0].metric}`}
                        >
                          {top3Repos[0].displayName} · {top3Repos[0].metric}
                        </div>
                      )}
                    </div>

                    <div
                      className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] backdrop-blur-sm p-6 min-w-0 wrapped-pop"
                      style={{ animationDelay:"180ms" }}
                    >
                      <div className="text-xs  tracking-[0.18em] text-[var(--text-secondary)]">
                        {t("peakDayLabel")}
                      </div>
                      <div
                        className="font-bold font-mono mt-2 text-[var(--accent)] whitespace-nowrap leading-tight pb-1 pr-1 tabular-nums"
                        style={{ fontSize:"44px" }}
                      >
                        {peakDay ? (
                          <span ref={animPeakCommits.ref}>{animPeakCommits.initialText}</span>
                        ) : (
                          "0"
                        )}
                      </div>
                      <div className="text-sm text-[var(--text-secondary)] mt-1 truncate">
                        {peakDay ? formatPeakDate(peakDay.date, locale) :"—"}
                      </div>
                    </div>

                    <div
                      className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] backdrop-blur-sm p-6 min-w-0 wrapped-pop"
                      style={{ animationDelay:"240ms" }}
                    >
                      <div className="text-xs  tracking-[0.18em] text-[var(--text-secondary)]">
                        {t("longestStreakLabel")}
                      </div>
                      <div
                        className="font-bold font-mono mt-2 text-[var(--accent)] whitespace-nowrap leading-tight pb-1 pr-1 tabular-nums"
                        style={{ fontSize:"44px" }}
                      >
                        <span ref={animLongestStreak.ref}>{animLongestStreak.initialText}</span>
                      </div>
                      {yearStats.longestStreakPeriod && (
                        <div
                          className="text-sm text-[var(--text-secondary)] mt-1 truncate"
                          title={yearStats.longestStreakPeriod}
                        >
                          {yearStats.longestStreakPeriod}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Compact 4-Column Mini Stats Strip */}
                  <div className="grid grid-cols-4 gap-4" data-testid="wrapped-mini-stats">
                    <div
                      className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 py-3 wrapped-pop"
                      style={{ animationDelay:"200ms" }}
                    >
                      <div className="text-2xs  tracking-[0.16em] text-[var(--text-muted)]">
                        {t("activeDaysLabel")}
                      </div>
                      <div className="text-xl font-bold font-mono mt-1 text-[var(--text-primary)]">
                        {yearStats.activeDays}{" "}
                        <span className="text-sm font-normal text-[var(--text-muted)]">
                          / {yearStats.daysInYear}
                        </span>
                      </div>
                    </div>

                    <div
                      className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 py-3 wrapped-pop"
                      style={{ animationDelay:"240ms" }}
                    >
                      <div className="text-2xs  tracking-[0.16em] text-[var(--text-muted)]">
                        {t("bestMonthLabel")}
                      </div>
                      <div className="text-xl font-bold font-mono mt-1 text-[var(--accent)] truncate">
                        {yearStats.bestMonthLabel}
                      </div>
                    </div>

                    <div
                      className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 py-3 wrapped-pop"
                      style={{ animationDelay:"280ms" }}
                    >
                      <div className="text-2xs  tracking-[0.16em] text-[var(--text-muted)]">
                        {t("favoriteWeekdayLabel")}
                      </div>
                      <div className="text-xl font-bold font-mono mt-1 text-[var(--accent)]">
                        {yearStats.favoriteWeekday}
                      </div>
                    </div>

                    <div
                      className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 py-3 wrapped-pop"
                      style={{ animationDelay:"320ms" }}
                    >
                      <div className="text-2xs  tracking-[0.16em] text-[var(--text-muted)]">
                        {t("avgActiveDayLabel")}
                      </div>
                      <div className="text-xl font-bold font-mono mt-1 text-[var(--stat-add)]">
                        {formatCount(yearStats.avgActiveDay)}
                      </div>
                    </div>
                  </div>

                  {/* Bottom: Top 3 Languages & Top 3 Repos */}
                  <div className="grid grid-cols-2 gap-8">
                    <div
                      className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-6 space-y-4 wrapped-pop"
                      style={{ animationDelay:"280ms" }}
                    >
                      <div className="text-xs  tracking-[0.18em] text-[var(--text-secondary)]">
                        {t("topLanguagesLabel")}
                      </div>
                      {top3Languages.length === 0 ? (
                        <div className="text-sm text-[var(--text-muted)]">{t("noLanguages")}</div>
                      ) : (
                        <>
                          <div className="h-4 w-full rounded-full overflow-hidden flex bg-[var(--border-default)]">
                            {top3Languages.map((l, i) => (
                              <div
                                key={l.language}
                                style={{
                                  width: `${l.percentage}%`,
                                  backgroundColor: l.color,
                                  animationDelay: `${300 + i * 60}ms`,
                                }}
                                className="h-full wrapped-grow-x"
                              />
                            ))}
                          </div>
                          <div className="flex items-center gap-6">
                            {top3Languages.map((l) => (
                              <div key={l.language} className="flex items-center gap-2 text-base">
                                <span
                                  className="w-3 h-3 rounded-full shrink-0"
                                  style={{ backgroundColor: l.color }}
                                />
                                <span className="font-semibold">{l.language}</span>
                                <span className="text-[var(--text-secondary)] font-mono text-sm">
                                  {l.percentage}%
                                </span>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </div>

                    <div
                      className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-6 space-y-3 wrapped-pop"
                      style={{ animationDelay:"320ms" }}
                    >
                      <div className="text-xs  tracking-[0.18em] text-[var(--text-secondary)]">
                        {t("topReposYear")}
                      </div>
                      {top3Repos.length === 0 ? (
                        <div className="text-sm text-[var(--text-muted)]">{t("noReposFound")}</div>
                      ) : (
                        <div className="space-y-2">
                          {top3Repos.map((r, i) => (
                            <div
                              key={r.key}
                              className="flex items-center justify-between gap-3 text-base"
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span className="text-[var(--text-muted)] font-mono text-sm shrink-0 whitespace-nowrap">
                                  #{i + 1}
                                </span>
                                <span className="font-mono font-medium min-w-0 truncate">
                                  {r.displayName}
                                </span>
                                {r.isPrivate && (
                                  <Lock className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                                )}
                              </div>
                              <span
                                className={`inline-flex items-center gap-1 font-mono text-sm shrink-0 whitespace-nowrap ${
                                  r.isStars ?"text-[var(--stat-warn)]" :"text-[var(--stat-add)]"
                                }`}
                              >
                                {r.isStars ? (
                                  <Star className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <GitCommit className="w-3.5 h-3.5 shrink-0" />
                                )}
                                {r.metric}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}

              {slideIndex === 1 && (
                <>
                  {compactHeader(t("wrappedSlideRhythm"))}

                  {/* Full-year 365-day contribution heatmap */}
                  <div
                    className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-5 space-y-3 wrapped-pop"
                    style={{ animationDelay:"120ms" }}
                  >
                    <div className="flex items-center justify-between text-xs  tracking-[0.18em] text-[var(--text-secondary)]">
                      <span>
                        {yearStats.activeDays} / {yearStats.daysInYear} {t("activeDaysLabel")}
                      </span>
                      <div className="flex items-center gap-1 text-2xs normal-case tracking-normal text-[var(--text-muted)]">
                        <span>{t("heatmapLess")}</span>
                        {["var(--heat-0)",
                          "var(--heat-1)",
                          "var(--heat-2)",
                          "var(--heat-3)",
                          "var(--heat-4)",
                        ].map((color) => (
                          <span
                            key={color}
                            className="w-2.5 h-2.5 rounded-[2px]"
                            style={{ backgroundColor: color }}
                          />
                        ))}
                        <span>{t("heatmapMore")}</span>
                      </div>
                    </div>

                    <div
                      className="grid w-full"
                      style={{
                        gridTemplateColumns: `repeat(${yearStats.heatmapWeeks.length}, minmax(0, 1fr))`,
                        gap: 3,
                      }}
                    >
                      {yearStats.heatmapWeeks.map((week, wIdx) => (
                        <div key={wIdx} className="grid grid-rows-7" style={{ gap: 3 }}>
                          {week.map((cell, dIdx) => (
                            <div
                              key={dIdx}
                              className="w-full rounded-[3px]"
                              style={{
                                height: 15,
                                backgroundColor: cell.inYear
                                  ? heatmapColor(cell.commits, yearStats.maxDayCommits)
                                  : "transparent",
                              }}
                            />
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 12-month bar chart */}
                  <div
                    className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-5 space-y-3 wrapped-pop"
                    style={{ animationDelay:"180ms" }}
                  >
                    <div className="flex items-center justify-between text-xs  tracking-[0.18em] text-[var(--text-secondary)]">
                      <span>{t("monthlyActivity")}</span>
                      <span className="font-mono text-[var(--accent)] normal-case tracking-normal text-sm">
                        {yearStats.bestMonthLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-12 gap-3 items-end" style={{ height: 165 }}>
                      {yearStats.months.map((m, i) => {
                        const heightPct =
                          yearStats.bestMonthCommits > 0
                            ? Math.max(
                                m.commits > 0 ? 8 : 2,
                                Math.round((m.commits / yearStats.bestMonthCommits) * 100)
                              )
                            : 2;
                        return (
                          <div
                            key={m.idx}
                            className="flex flex-col items-center justify-end h-full gap-1"
                          >
                            <span
                              className={`text-xs font-mono leading-none ${
                                m.isPeak ?"text-[var(--stat-add)] font-bold" :"text-[var(--text-secondary)]"
                              }`}
                            >
                              {formatCount(m.commits)}
                            </span>
                            <div className="w-full flex-1 flex items-end">
                              <div
                                className="w-full rounded-t-md wrapped-grow-y"
                                style={{
                                  height: `${heightPct}%`,
                                  animationDelay: `${200 + i * 28}ms`,
                                  background: m.isPeak ? "var(--stat-add)" : "var(--accent)",
                                }}
                              />
                            </div>
                            <span
                              className={`text-xs  tracking-wide ${
                                m.isPeak ?"text-[var(--text-primary)] font-semibold" :"text-[var(--text-muted)]"
                              }`}
                            >
                              {m.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Compact footer pills */}
                  <div
                    className="flex items-center gap-4 wrapped-pop"
                    style={{ animationDelay:"260ms" }}
                  >
                    <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 py-1 text-sm">
                      <span className="text-[var(--text-muted)]">{t("weekendShareLabel")}:</span>
                      <span className="font-mono font-bold text-[var(--accent)]">
                        {yearStats.weekendPct}%
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 py-1 text-sm">
                      <span className="text-[var(--text-muted)]">{t("longestBreakLabel")}:</span>
                      <span className="font-mono font-bold text-[var(--accent)]">
                        {yearStats.longestBreak}d
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 py-1 text-sm">
                      <span className="text-[var(--text-muted)]">{t("avgActiveDayLabel")}:</span>
                      <span className="font-mono font-bold text-[var(--stat-add)]">
                        {formatCount(yearStats.avgActiveDay)}
                      </span>
                    </div>
                  </div>
                </>
              )}

              {slideIndex === 2 && (
                <>
                  {compactHeader(t("wrappedSlideProjects"))}

                  <div className="grid grid-cols-5 gap-6 flex-1 min-h-0 my-5">
                    {/* Left 60% (3/5): Top 10 Repositories */}
                    <div
                      className="col-span-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-6 flex flex-col justify-between min-h-0 wrapped-pop"
                      style={{ animationDelay:"120ms" }}
                    >
                      <div className="flex items-center justify-between text-xs  tracking-[0.18em] text-[var(--text-secondary)] mb-3">
                        <span>{t("topReposYear")}</span>
                        <span className="font-mono normal-case tracking-normal text-[var(--text-muted)]">
                          {t("shareOfYear")}
                        </span>
                      </div>

                      {top10Repos.length === 0 ? (
                        <div className="flex-1 flex items-center justify-center text-sm text-[var(--text-muted)]">
                          {t("noReposFound")}
                        </div>
                      ) : (
                        <div className="space-y-2 flex-1 flex flex-col justify-center">
                          {top10Repos.map((r, i) => {
                            const maxShare = Math.max(1, top10Repos[0]?.sharePct ?? 1);
                            const barWidth = Math.max(4, Math.round((r.sharePct / maxShare) * 100));
                            return (
                              <div key={r.key} className="space-y-1">
                                <div className="flex items-center justify-between gap-3 text-sm">
                                  <div className="flex items-center gap-2 min-w-0 flex-1">
                                    <span className="text-[var(--text-muted)] font-mono text-xs w-6 shrink-0 whitespace-nowrap">
                                      #{i + 1}
                                    </span>
                                    <span className="font-mono font-medium min-w-0 truncate">
                                      {r.displayName}
                                    </span>
                                    {r.isPrivate && (
                                      <Lock className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                                    )}
                                  </div>
                                  <div className="flex items-center gap-3 font-mono text-xs shrink-0 whitespace-nowrap">
                                    <span
                                      className={`inline-flex items-center gap-1 font-semibold shrink-0 whitespace-nowrap ${
                                        r.isStars ?"text-[var(--stat-warn)]" :"text-[var(--stat-add)]"
                                      }`}
                                    >
                                      {r.isStars ? (
                                        <Star className="w-3 h-3 shrink-0" />
                                      ) : (
                                        <GitCommit className="w-3 h-3 shrink-0" />
                                      )}
                                      {r.metric}
                                    </span>
                                    <span className="text-[var(--text-muted)] w-11 text-right shrink-0 whitespace-nowrap">
                                      {r.sharePct}%
                                    </span>
                                  </div>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-[var(--border-default)] overflow-hidden">
                                  <div
                                    className="h-full rounded-full wrapped-grow-x"
                                    style={{
                                      width: `${barWidth}%`,
                                      animationDelay: `${180 + i * 35}ms`,
                                      background: r.isStars ? "var(--stat-warn)" : "var(--stat-add)",
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Right 40% (2/5): Top 6 Languages */}
                    <div
                      className="col-span-2 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-6 flex flex-col justify-between wrapped-pop"
                      style={{ animationDelay:"200ms" }}
                    >
                      <div className="space-y-5">
                        <div className="text-xs  tracking-[0.18em] text-[var(--text-secondary)]">
                          {t("topLanguagesLabel")}
                        </div>

                        {top6Languages.length === 0 ? (
                          <div className="text-sm text-[var(--text-muted)]">{t("noLanguages")}</div>
                        ) : (
                          <>
                            <div className="h-5 w-full rounded-full overflow-hidden flex bg-[var(--border-default)]">
                              {top6Languages.map((l, i) => (
                                <div
                                  key={l.language}
                                  style={{
                                    width: `${l.percentage}%`,
                                    backgroundColor: l.color,
                                    animationDelay: `${260 + i * 50}ms`,
                                  }}
                                  className="h-full wrapped-grow-x"
                                />
                              ))}
                            </div>

                            <div className="space-y-3.5 pt-2">
                              {top6Languages.map((l) => (
                                <div
                                  key={l.language}
                                  className="flex items-center justify-between gap-3"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <span
                                      className="w-3.5 h-3.5 rounded-full shrink-0"
                                      style={{ backgroundColor: l.color }}
                                    />
                                    <span className="text-base font-semibold truncate">
                                      {l.language}
                                    </span>
                                  </div>
                                  <span className="font-mono text-base text-[var(--text-primary)] shrink-0">
                                    {l.percentage}%
                                  </span>
                                </div>
                              ))}
                            </div>
                          </>
                        )}
                      </div>

                      <div className="pt-4 border-t border-[var(--border-default)] flex items-center justify-between text-xs text-[var(--text-muted)] font-mono">
                        <span>{t("totalContributions")}</span>
                        <span className="text-[var(--stat-add)] font-semibold">
                          {formatCount(totalContributions)}
                        </span>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {slideIndex === 3 && (
                <>
                  {compactHeader(t("wrappedSlideCompare"))}

                  <div className="flex flex-col gap-5 flex-1 justify-center my-4">
                    {/* Big Comparison Card when prevYearTotal != null */}
                    {comparison && prevYearTotal != null && (
                      <div
                        className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-8 py-6 flex items-center justify-between gap-6 wrapped-pop"
                        style={{ animationDelay:"120ms" }}
                      >
                        <div className="flex items-baseline gap-5">
                          <span className="text-6xl font-black font-mono text-[var(--text-primary)] whitespace-nowrap">
                            <span ref={animTotalContributions.ref}>{animTotalContributions.initialText}</span>
                          </span>
                          <span className="text-xl text-[var(--text-muted)] font-medium">
                            {t("vsPrevYear")} {prevYear ?? year - 1}:{" "}
                            <span className="font-mono text-[var(--text-primary)]">
                              {formatCount(prevYearTotal)}
                            </span>
                          </span>
                        </div>

                        <div
                          className={`inline-flex items-center gap-2 rounded-full px-5 py-2 text-2xl font-bold font-mono border whitespace-nowrap shrink-0 ${
                            comparison.isPositive
                              ? "border-[var(--stat-add)]/40 bg-[var(--accent-solid-hover)]/20 text-[var(--stat-add)]"
                              : "border-[var(--stat-del)]/40 bg-[var(--stat-del)]/20 text-[var(--stat-del)]"
                          }`}
                        >
                          {comparison.isPositive ? (
                            <TrendingUp className="w-6 h-6" />
                          ) : (
                            <TrendingDown className="w-6 h-6" />
                          )}
                          {comparison.isPositive ?"+" :""}
                          <span ref={animComparisonPct.ref}>{animComparisonPct.initialText}</span>
                        </div>
                      </div>
                    )}

                    {/* 2x2 Showcase Grid */}
                    <div className="grid grid-cols-2 gap-5">
                      {/* Consistency */}
                      <div
                        className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-7 space-y-2 wrapped-pop"
                        style={{ animationDelay:"180ms" }}
                      >
                        <div className="text-xs  tracking-[0.18em] text-[var(--text-secondary)]">
                          {t("consistencyLabel")}
                        </div>
                        <div className="text-5xl font-black font-mono text-[var(--stat-add)] whitespace-nowrap">
                          {yearStats.consistencyPct}%
                        </div>
                        <div className="text-base text-[var(--text-secondary)] font-mono">
                          {yearStats.activeDays} / {yearStats.daysInYear}{" "}
                          <span className="font-sans text-[var(--text-muted)]">
                            {t("activeDaysLabel")}
                          </span>
                        </div>
                      </div>

                      {/* Weekday vs Weekend split */}
                      <div
                        className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-7 flex flex-col justify-between gap-4 wrapped-pop"
                        style={{ animationDelay:"220ms" }}
                      >
                        <div className="text-xs  tracking-[0.18em] text-[var(--text-secondary)]">
                          {t("weekdaysShareLabel")} / {t("weekendShareLabel")}
                        </div>
                        <div className="space-y-3">
                          <div className="h-5 w-full rounded-full overflow-hidden flex bg-[var(--border-default)]">
                            <div
                              className="h-full wrapped-grow-x"
                              style={{
                                width: `${yearStats.weekdayPct}%`,
                                animationDelay:"260ms",
                                background: "var(--accent)",
                              }}
                            />
                            <div
                              className="h-full wrapped-grow-x"
                              style={{
                                width: `${yearStats.weekendPct}%`,
                                animationDelay:"320ms",
                                background: "var(--stat-warn)",
                              }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-base font-mono">
                            <span className="text-[var(--accent)] font-semibold">
                              {t("weekdaysShareLabel")} {yearStats.weekdayPct}%
                            </span>
                            <span className="text-[var(--stat-warn)] font-semibold">
                              {t("weekendShareLabel")} {yearStats.weekendPct}%
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Longest streak vs Longest break */}
                      <div
                        className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-7 space-y-2 wrapped-pop"
                        style={{ animationDelay:"260ms" }}
                      >
                        <div className="text-xs  tracking-[0.18em] text-[var(--text-secondary)]">
                          {t("longestStreakLabel")} / {t("longestBreakLabel")}
                        </div>
                        <div className="flex items-baseline gap-4 whitespace-nowrap">
                          <span className="text-5xl font-black font-mono text-[var(--stat-add)]">
                            {longestStreak}d
                          </span>
                          <span className="text-2xl text-[var(--text-muted)]">vs</span>
                          <span className="text-5xl font-black font-mono text-[var(--text-secondary)]">
                            {yearStats.longestBreak}d
                          </span>
                        </div>
                        <div className="text-sm text-[var(--text-muted)]">
                          {t("longestStreakLabel")} · {t("longestBreakLabel")}
                        </div>
                      </div>

                      {/* Peak day & Favorite weekday */}
                      <div
                        className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-7 space-y-2 wrapped-pop"
                        style={{ animationDelay:"300ms" }}
                      >
                        <div className="text-xs  tracking-[0.18em] text-[var(--text-secondary)]">
                          {t("peakDayLabel")} · {t("favoriteWeekdayLabel")}
                        </div>
                        <div className="text-4xl font-black font-mono text-[var(--accent)]">
                          {peakDay ? formatPeakDate(peakDay.date, locale) :"—"}
                        </div>
                        <div className="text-base text-[var(--text-secondary)] font-mono">
                          ({peakDay ? formatCount(peakDay.commits) :"0"}) ·{" "}
                          <span className="text-[var(--accent)] font-semibold">
                            {yearStats.favoriteWeekday}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {footer}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
