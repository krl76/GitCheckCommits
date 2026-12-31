import { describe, expect, it } from "vitest";
import type { TeamInsights } from "../../api/types";
import {
  computeActivityRhythm,
  computeHourlyRhythm,
  computeProfileAchievements,
} from "./profileInsights";

function makeTeamInsights(heatmap: number[][]): TeamInsights {
  return {
    heatmap,
    weekendPct: 0,
    nightPct: 0,
    chronotype: "balanced",
    peakHour: 0,
    peakWeekday: 0,
    totalCommits: 0,
    totalLines: 0,
    churnRatio: 0,
    avgCommitSize: 0,
    hotspots: [],
    ownership: [],
    commitHygiene: {
      total: 0,
      conventional: 0,
      conventionalPct: 0,
      typeCounts: {},
      fixupWip: 0,
      avgSubjectLen: 0,
      longSubjects: 0,
    },
  };
}

describe("profileInsights", () => {
  it("computes longest break strictly between first and last active days", () => {
    const activity = [
      { profileId: 1, dayBucket: "2026-01-01", commits: 0, prs: 0, issues: 0 },
      { profileId: 1, dayBucket: "2026-01-02", commits: 0, prs: 0, issues: 0 },
      { profileId: 1, dayBucket: "2026-01-03", commits: 5, prs: 0, issues: 0 }, // Sat (5)
      { profileId: 1, dayBucket: "2026-01-04", commits: 0, prs: 0, issues: 0 },
      { profileId: 1, dayBucket: "2026-01-05", commits: 0, prs: 0, issues: 0 },
      { profileId: 1, dayBucket: "2026-01-06", commits: 0, prs: 0, issues: 0 },
      { profileId: 1, dayBucket: "2026-01-07", commits: 0, prs: 0, issues: 0 },
      { profileId: 1, dayBucket: "2026-01-08", commits: 10, prs: 0, issues: 0 }, // Thu (3)
      { profileId: 1, dayBucket: "2026-01-09", commits: 0, prs: 0, issues: 0 },
    ];
    const rhythm = computeActivityRhythm(activity);
    expect(rhythm.longestBreak).toBe(4);
    expect(rhythm.longestBreakStart).toBe("2026-01-04");
    expect(rhythm.longestBreakEnd).toBe("2026-01-07");
    expect(rhythm.peakWeekday).toBe(3);
    expect(rhythm.peakWeekdayPct).toBe(67);
    expect(rhythm.weekendPct).toBe(33);
    expect(rhythm.totalCommits).toBe(15);
    expect(rhythm.maxDayCommits).toBe(10);
  });

  it("computes hourly rhythm from TeamInsights heatmap", () => {
    const heatmap = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
    heatmap[0][23] = 5; // night (peak)
    heatmap[1][2] = 1; // night
    heatmap[2][9] = 4; // morning
    const hourly = computeHourlyRhythm(makeTeamInsights(heatmap));
    expect(hourly.totalCommits).toBe(10);
    expect(hourly.peakHour).toBe(23);
    expect(hourly.peakHourPct).toBe(50);
    expect(hourly.nightPct).toBe(60);
    expect(hourly.morningPct).toBe(40);
  });

  it("unlocks achievements accurately including 10k Commit Machine threshold", () => {
    const hourly = {
      hourTotals: Array.from({ length: 24 }, () => 0),
      totalCommits: 100,
      peakHour: 23,
      peakHourPct: 30,
      nightPct: 35,
      morningPct: 10,
    };

    const locked9999 = computeProfileAchievements({
      totalCommits: 9999,
      maxDayCommits: 120,
      longestStreak: 31,
      longestBreak: 30,
      weekendPct: 35,
      peakWeekday: 4,
      languageCount: 5,
      hourly,
    });
    const byId = Object.fromEntries(locked9999.map((a) => [a.id, a.unlocked]));
    expect(byId["commit-machine"]).toBe(false);
    expect(byId["night-owl"]).toBe(true);
    expect(byId["early-bird"]).toBe(false);
    expect(byId["weekend-warrior"]).toBe(true);
    expect(byId["in-the-zone"]).toBe(true);
    expect(byId["unstoppable"]).toBe(true);
    expect(byId["touch-grass"]).toBe(true);
    expect(byId["hibernate"]).toBe(true);
    expect(byId["burst-coder"]).toBe(true);
    expect(byId["prompt-tornado"]).toBe(true);
    expect(byId["polyglot"]).toBe(true);
    expect(byId["friday-deploy"]).toBe(true);

    const unlocked10k = computeProfileAchievements({
      totalCommits: 10_000,
      maxDayCommits: 0,
      longestStreak: 0,
      longestBreak: 0,
      weekendPct: 0,
      peakWeekday: -1,
      languageCount: 0,
      hourly: computeHourlyRhythm(null),
    });
    const cm = unlocked10k.find((a) => a.id === "commit-machine");
    expect(cm?.unlocked).toBe(true);
  });
});
