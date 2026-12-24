import { buildLanguageChartOption, buildMiniChartOption, buildOverviewOption } from "./chartOptions";
import type { LanguageStat, TimeBucket } from "../api/types";
import { chartTokens } from "./tokens";

describe("chartOptions", () => {
  const buckets: TimeBucket[] = [
    { timestamp: 1735689600, commits: 4, additions: 100, deletions: 10 },
    { timestamp: 1736294400, commits: 12, additions: 300, deletions: 40 },
  ];

  const langs: LanguageStat[] = [
    { extension: ".ts", language: "TypeScript", commits: 10, additions: 400, deletions: 50, percentage: 80 },
  ];

  it("locks contributor mini-chart Y-axis to sharedMaxY and aligns X length", () => {
    const opt = buildMiniChartOption(buckets, [4, 0], 50, "commits", "en");
    expect((opt.yAxis as { max?: number }).max).toBe(50);
    expect((opt.xAxis as { data: string[] }).data).toHaveLength(2);
  });

  it("includes dataZoom slider on overview chart", () => {
    const opt = buildOverviewOption(buckets, "commits", 0, 100, "en");
    expect(Array.isArray(opt.dataZoom)).toBe(true);
    expect((opt.dataZoom as unknown[]).length).toBeGreaterThan(0);
  });

  it("styles chart tooltips from the shared theme tokens", () => {
    const tokens = chartTokens();
    const langOpt = buildLanguageChartOption(langs);
    const overview = buildOverviewOption(buckets, "commits", 0, 100, "en");
    const expected = {
      backgroundColor: tokens.bgSurface,
      borderColor: tokens.borderDefault,
      textStyle: { color: tokens.textPrimary },
    };
    expect(langOpt.tooltip).toMatchObject(expected);
    expect(overview.tooltip).toMatchObject(expected);
  });

  it("localizes the Y-axis name instead of hardcoding English", () => {
    const en = (buildOverviewOption(buckets, "commits", 0, 100, "en").yAxis as { name?: string }).name;
    const ru = (buildOverviewOption(buckets, "commits", 0, 100, "ru").yAxis as { name?: string }).name;
    const miniRu = (buildMiniChartOption(buckets, [4, 0], 50, "commits", "ru").yAxis as { name?: string }).name;
    expect(en).toBe("Contributions");
    expect(ru).toBe("Вклад");
    expect(miniRu).toBe("Вклад");
  });
});
