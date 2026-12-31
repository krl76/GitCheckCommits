import type { GitHubProfileActivity, TeamInsights } from "../../api/types";
import type { TranslationKey } from "../../i18n";

const DAY_MS = 86_400_000;

function parseDayUTC(dayBucket: string): number {
  const [y, m, d] = dayBucket.split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function formatDayUTC(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export interface ActivityRhythm {
  longestBreak: number;
  longestBreakStart: string | null;
  longestBreakEnd: string | null;
  weekdayTotals: number[]; // 0=Mon..6=Sun
  peakWeekday: number; // 0=Mon..6=Sun, or -1 if empty
  peakWeekdayPct: number;
  weekendPct: number;
  totalCommits: number;
  maxDayCommits: number;
}

export function computeActivityRhythm(activity: GitHubProfileActivity[]): ActivityRhythm {
  const weekdayTotals = [0, 0, 0, 0, 0, 0, 0];
  if (activity.length === 0) {
    return {
      longestBreak: 0,
      longestBreakStart: null,
      longestBreakEnd: null,
      weekdayTotals,
      peakWeekday: -1,
      peakWeekdayPct: 0,
      weekendPct: 0,
      totalCommits: 0,
      maxDayCommits: 0,
    };
  }

  const byDay = new Map<string, number>();
  let totalCommits = 0;
  let maxDayCommits = 0;
  let firstActiveMs: number | null = null;
  let lastActiveMs: number | null = null;

  for (const item of activity) {
    const next = (byDay.get(item.dayBucket) ?? 0) + item.commits;
    byDay.set(item.dayBucket, next);
    totalCommits += item.commits;
    if (next > maxDayCommits) maxDayCommits = next;
    if (item.commits > 0) {
      const ms = parseDayUTC(item.dayBucket);
      const monIdx = (new Date(ms).getUTCDay() + 6) % 7;
      weekdayTotals[monIdx] += item.commits;
      if (firstActiveMs === null || ms < firstActiveMs) firstActiveMs = ms;
      if (lastActiveMs === null || ms > lastActiveMs) lastActiveMs = ms;
    }
  }

  let longestBreak = 0;
  let longestBreakStart: string | null = null;
  let longestBreakEnd: string | null = null;

  if (firstActiveMs !== null && lastActiveMs !== null && lastActiveMs > firstActiveMs) {
    let runLen = 0;
    let runStart: string | null = null;
    for (let ms = firstActiveMs + DAY_MS; ms < lastActiveMs; ms += DAY_MS) {
      const day = formatDayUTC(ms);
      if ((byDay.get(day) ?? 0) === 0) {
        if (runLen === 0) runStart = day;
        runLen += 1;
        if (runLen > longestBreak) {
          longestBreak = runLen;
          longestBreakStart = runStart;
          longestBreakEnd = day;
        }
      } else {
        runLen = 0;
        runStart = null;
      }
    }
  }

  let peakWeekday = -1;
  let peakVal = 0;
  for (let i = 0; i < 7; i++) {
    if (weekdayTotals[i] > peakVal) {
      peakVal = weekdayTotals[i];
      peakWeekday = i;
    }
  }

  const peakWeekdayPct = totalCommits > 0 ? Math.round((peakVal / totalCommits) * 100) : 0;
  const weekendCommits = weekdayTotals[5] + weekdayTotals[6];
  const weekendPct = totalCommits > 0 ? Math.round((weekendCommits / totalCommits) * 100) : 0;

  return {
    longestBreak,
    longestBreakStart,
    longestBreakEnd,
    weekdayTotals,
    peakWeekday,
    peakWeekdayPct,
    weekendPct,
    totalCommits,
    maxDayCommits,
  };
}

export interface HourlyRhythm {
  hourTotals: number[]; // length 24 (00..23)
  totalCommits: number;
  peakHour: number; // 0..23, or -1 if empty
  peakHourPct: number;
  nightPct: number; // 22:00..04:59
  morningPct: number; // 06:00..11:59
}

export function computeHourlyRhythm(insights: TeamInsights | null): HourlyRhythm {
  const hourTotals = Array.from({ length: 24 }, () => 0);
  if (!insights?.heatmap) {
    return {
      hourTotals,
      totalCommits: 0,
      peakHour: -1,
      peakHourPct: 0,
      nightPct: 0,
      morningPct: 0,
    };
  }

  let totalCommits = 0;
  let nightCount = 0;
  let morningCount = 0;
  for (let d = 0; d < insights.heatmap.length; d++) {
    const row = insights.heatmap[d];
    if (!row) continue;
    for (let h = 0; h < 24; h++) {
      const c = row[h] ?? 0;
      hourTotals[h] += c;
      totalCommits += c;
      if (h >= 22 || h < 5) nightCount += c;
      if (h >= 6 && h <= 11) morningCount += c;
    }
  }

  let peakHour = -1;
  let peakVal = 0;
  for (let h = 0; h < 24; h++) {
    if (hourTotals[h] > peakVal) {
      peakVal = hourTotals[h];
      peakHour = h;
    }
  }

  return {
    hourTotals,
    totalCommits,
    peakHour,
    peakHourPct: totalCommits > 0 ? Math.round((peakVal / totalCommits) * 100) : 0,
    nightPct: totalCommits > 0 ? (nightCount / totalCommits) * 100 : 0,
    morningPct: totalCommits > 0 ? (morningCount / totalCommits) * 100 : 0,
  };
}

export interface ProfileAchievement {
  id: string;
  emoji: string;
  titleKey: TranslationKey;
  descKey: TranslationKey;
  unlocked: boolean;
  tone: "purple" | "amber" | "green" | "blue" | "rose" | "emerald";
}

export interface AchievementInput {
  totalCommits: number;
  maxDayCommits: number;
  longestStreak: number;
  longestBreak: number;
  weekendPct: number;
  peakWeekday: number; // 0=Mon..6=Sun, Friday=4
  languageCount: number;
  hourly: HourlyRhythm;
}

export function computeProfileAchievements(input: AchievementInput): ProfileAchievement[] {
  const hasHourly = input.hourly.totalCommits > 0;
  return [
    {
      id: "night-owl",
      emoji: "🦉",
      titleKey: "achNightOwl",
      descKey: "achNightOwlDesc",
      unlocked: hasHourly && input.hourly.nightPct >= 25,
      tone: "purple",
    },
    {
      id: "early-bird",
      emoji: "🌅",
      titleKey: "achEarlyBird",
      descKey: "achEarlyBirdDesc",
      unlocked: hasHourly && input.hourly.morningPct >= 30,
      tone: "amber",
    },
    {
      id: "weekend-warrior",
      emoji: "⚔️",
      titleKey: "achWeekendWarrior",
      descKey: "achWeekendWarriorDesc",
      unlocked: input.totalCommits > 0 && input.weekendPct >= 30,
      tone: "rose",
    },
    {
      id: "in-the-zone",
      emoji: "🔥",
      titleKey: "achInTheZone",
      descKey: "achInTheZoneDesc",
      unlocked: input.longestStreak >= 14,
      tone: "amber",
    },
    {
      id: "unstoppable",
      emoji: "⚡",
      titleKey: "achUnstoppable",
      descKey: "achUnstoppableDesc",
      unlocked: input.longestStreak >= 30,
      tone: "blue",
    },
    {
      id: "touch-grass",
      emoji: "🌿",
      titleKey: "achTouchGrass",
      descKey: "achTouchGrassDesc",
      unlocked: input.longestBreak >= 7,
      tone: "green",
    },
    {
      id: "hibernate",
      emoji: "🐻",
      titleKey: "achHibernate",
      descKey: "achHibernateDesc",
      unlocked: input.longestBreak >= 30,
      tone: "emerald",
    },
    {
      id: "burst-coder",
      emoji: "🚀",
      titleKey: "achBurstCoder",
      descKey: "achBurstCoderDesc",
      unlocked: input.maxDayCommits >= 50,
      tone: "blue",
    },
    {
      id: "prompt-tornado",
      emoji: "🌪️",
      titleKey: "achPromptTornado",
      descKey: "achPromptTornadoDesc",
      unlocked: input.maxDayCommits >= 100,
      tone: "purple",
    },
    {
      id: "commit-machine",
      emoji: "🤖",
      titleKey: "achCommitMachine",
      descKey: "achCommitMachineDesc",
      unlocked: input.totalCommits >= 10_000,
      tone: "amber",
    },
    {
      id: "polyglot",
      emoji: "🧬",
      titleKey: "achPolyglot",
      descKey: "achPolyglotDesc",
      unlocked: input.languageCount >= 5,
      tone: "emerald",
    },
    {
      id: "friday-deploy",
      emoji: "🧨",
      titleKey: "achFridayDeploy",
      descKey: "achFridayDeployDesc",
      unlocked: input.totalCommits > 0 && input.peakWeekday === 4,
      tone: "rose",
    },
  ];
}
