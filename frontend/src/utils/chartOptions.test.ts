import { buildMiniChartOption, buildOverviewOption } from "./chartOptions";
import type { TimeBucket } from "../api/types";

describe("chartOptions", () => {
  const buckets: TimeBucket[] = [
    { timestamp: 1735689600, commits: 4, additions: 100, deletions: 10 },
    { timestamp: 1736294400, commits: 12, additions: 300, deletions: 40 },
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
});
