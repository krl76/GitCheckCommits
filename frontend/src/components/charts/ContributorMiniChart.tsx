import { useMemo } from "react";
import type { MetricType, TimeBucket } from "../../api/types";
import { translate } from "../../i18n";
import { formatCount, formatShortDate } from "../../utils/format";

function metricLabel(language: string | undefined, metric: MetricType): string {
  if (metric === "additions") return translate(language, "colorAdditions");
  if (metric === "deletions") return translate(language, "colorDeletions");
  return translate(language, "commitsColumn");
}

interface Props {
  buckets: TimeBucket[];
  series: number[];
  sharedMaxY: number;
  metric: MetricType;
  language: string | undefined;
}

export function ContributorMiniChart({ buckets, series, sharedMaxY, metric, language }: Props) {
  const bars = useMemo(() => {
    const max = Math.max(1, sharedMaxY);
    const width = 300;
    const height = 100;
    const count = Math.max(series.length, buckets.length);
    const gap = count > 1 ? 2 : 0;
    const step = count > 0 ? width / count : width;
    const barWidth = Math.max(1, step - gap);
    return Array.from({ length: count }, (_, i) => {
      const value = series[i] ?? 0;
      const h = Math.max(0, Math.min(1, value / max)) * height;
      return { x: i * step, y: height - h, width: barWidth, height: h, value, timestamp: buckets[i]?.timestamp };
    });
  }, [buckets, series, sharedMaxY]);

  const color = "var(--accent)";

  return (
    <div className="w-full h-[150px]">
      <svg viewBox="0 0 300 100" preserveAspectRatio="none" className="w-full h-full" role="img" aria-label={metricLabel(language, metric)}>
        {bars.map((bar, i) => (
          <rect key={i} x={bar.x} y={bar.y} width={bar.width} height={bar.height} fill={color} rx={0.8}>
            {bar.timestamp !== undefined && (
              <title>
                {formatShortDate(bar.timestamp)}: {formatCount(bar.value)}
              </title>
            )}
          </rect>
        ))}
      </svg>
    </div>
  );
}
