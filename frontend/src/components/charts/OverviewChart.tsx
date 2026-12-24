import { translate } from "../../i18n";
import { useEffect, useMemo, useRef } from "react";
import type * as echarts from "echarts";
import type { MetricType, TimeBucket } from "../../api/types";
import { buildOverviewOption } from "../../utils/chartOptions";
import { EChartBox } from "./EChartBox";

interface OverviewChartProps {
  buckets: TimeBucket[];
  metric: MetricType;
  windowStart: number;
  windowEnd: number;
  language: string | undefined;
  onRangeChange: (fromUnix: number | null, toUnix: number | null) => void;
  onInstance?: (inst: echarts.ECharts | null) => void;
}

export function OverviewChart({
  buckets,
  metric,
  windowStart,
  windowEnd,
  language,
  onRangeChange,
  onInstance,
}: OverviewChartProps) {
  const timerRef = useRef<number | null>(null);
  /* canvas charts are invisible to screen readers without a name */
  const label = translate(
    language,
    metric === "additions" ? "additionsOverTime" : metric === "deletions" ? "deletionsOverTime" : "commitsOverTime"
  );

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const { startPct, endPct } = useMemo(() => {
    if (buckets.length <= 1) return { startPct: 0, endPct: 100 };
    const min = buckets[0].timestamp;
    const max = buckets[buckets.length - 1].timestamp;
    if (max <= min) return { startPct: 0, endPct: 100 };
    const sp = Math.max(0, Math.min(100, ((windowStart - min) / (max - min)) * 100));
    const ep = Math.max(sp, Math.min(100, ((windowEnd - min) / (max - min)) * 100));
    return { startPct: sp, endPct: ep };
  }, [buckets, windowStart, windowEnd]);

  const option = useMemo(
    () => buildOverviewOption(buckets, metric, startPct, endPct, language),
    [buckets, metric, startPct, endPct, language]
  );

  const handleZoom = (sPct: number, ePct: number) => {
    if (buckets.length === 0) return;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (sPct <= 0.5 && ePct >= 99.5) {
        onRangeChange(null, null);
        return;
      }
      const sIdx = Math.max(0, Math.min(buckets.length - 1, Math.floor((sPct / 100) * (buckets.length - 1))));
      const eIdx = Math.max(sIdx, Math.min(buckets.length - 1, Math.ceil((ePct / 100) * (buckets.length - 1))));
      // Include the entire end bucket (+7d buffer handled cleanly by next bucket - 1s)
      const endTs = eIdx + 1 < buckets.length ? buckets[eIdx + 1].timestamp - 1 : buckets[eIdx].timestamp + 7 * 86400;
      onRangeChange(buckets[sIdx].timestamp, endTs);
    }, 110);
  };

  return (
    <EChartBox
      option={option}
      label={label}
      className="w-full h-[270px]"
      onDataZoom={handleZoom}
      onInstance={onInstance}
    />
  );
}
