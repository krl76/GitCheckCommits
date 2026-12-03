import { buildLanguageChartOption, buildMiniChartOption, buildOverviewOption } from "./chartOptions";
import type { LanguageStat, TimeBucket } from "../api/types";

describe("chartOptions", () => {
  const buckets: TimeBucket[] = [
    { timestamp: 1735689600, commits: 4, additions: 100, deletions: 10 },
    { timestamp: 1736294400, commits: 12, additions: 300, deletions: 40 },
  ];

  const langs: LanguageStat[] = [
    { extension: ".ts", language: "TypeScript", commits: 10, additions: 400, deletions: 50, percentage: 80 },
  ];

  it("locks contributor mini-chart Y-axis to sharedMaxY and aligns X length", () => {
    const opt = buildMiniChartOption(buckets, [4, 0], 50, "commits", true);
    expect((opt.yAxis as { max?: number }).max).toBe(50);
    expect((opt.xAxis as { data: string[] }).data).toHaveLength(2);
  });

  it("includes dataZoom slider on overview chart", () => {
    const opt = buildOverviewOption(buckets, "commits", 0, 100, true);
    expect(Array.isArray(opt.dataZoom)).toBe(true);
    expect((opt.dataZoom as unknown[]).length).toBeGreaterThan(0);
  });

  it("styles buildLanguageChartOption tooltip consistently for dark and light themes", () => {
    const darkLang = buildLanguageChartOption(langs, true);
    const darkOverview = buildOverviewOption(buckets, "commits", 0, 100, true);
    expect(darkLang.tooltip).toMatchObject({
      backgroundColor: (darkOverview.tooltip as { backgroundColor?: string }).backgroundColor,
      borderColor: (darkOverview.tooltip as { borderColor?: string }).borderColor,
      textStyle: {
        color: (darkOverview.tooltip as { textStyle?: { color?: string } }).textStyle?.color,
      },
    });

    const lightLang = buildLanguageChartOption(langs, false);
    const lightOverview = buildOverviewOption(buckets, "commits", 0, 100, false);
    expect(lightLang.tooltip).toMatchObject({
      backgroundColor: (lightOverview.tooltip as { backgroundColor?: string }).backgroundColor,
      borderColor: (lightOverview.tooltip as { borderColor?: string }).borderColor,
      textStyle: {
        color: (lightOverview.tooltip as { textStyle?: { color?: string } }).textStyle?.color,
      },
    });
  });
});
