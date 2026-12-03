import { useMemo } from "react";
import type { MetricType, TimeBucket } from "../../api/types";
import { buildMiniChartOption } from "../../utils/chartOptions";
import { EChartBox } from "./EChartBox";

interface Props {
  buckets: TimeBucket[];
  series: number[];
  sharedMaxY: number;
  metric: MetricType;
  isDark: boolean;
}

export function ContributorMiniChart({ buckets, series, sharedMaxY, metric, isDark }: Props) {
  const option = useMemo(
    () => buildMiniChartOption(buckets, series, sharedMaxY, metric, isDark),
    [buckets, series, sharedMaxY, metric, isDark]
  );
  return <EChartBox option={option} className="w-full h-[150px]" />;
}
