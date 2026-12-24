import type { EChartsOption } from "echarts";
import type { LanguageStat, MetricType, TimeBucket } from "../api/types";
import { translate } from "../i18n";
import { formatAxisMonth, formatCount, formatShortDate } from "./format";
import { prefersReducedMotion } from "./motion";
import { chartTokens, withAlpha } from "./tokens";

function bucketVal(b: TimeBucket, metric: MetricType): number {
  if (metric === "additions") return b.additions;
  if (metric === "deletions") return b.deletions;
  return b.commits;
}

/** Short series label for tooltips; the metric name used to leak as raw English. */
function metricLabel(language: string | undefined, metric: MetricType): string {
  if (metric === "additions") return translate(language, "colorAdditions");
  if (metric === "deletions") return translate(language, "colorDeletions");
  return translate(language, "commitsColumn");
}

function firstIndex(params: unknown): number {
  const list = Array.isArray(params) ? params : [params];
  return (list[0] as { dataIndex?: number })?.dataIndex ?? 0;
}

export function buildOverviewOption(
  buckets: TimeBucket[],
  metric: MetricType,
  startPercent: number,
  endPercent: number,
  language: string | undefined
): EChartsOption {
  const t = chartTokens();
  const accent = t.accent;

  return {
    animationDuration: prefersReducedMotion() ? 0 : 220,
    backgroundColor: "transparent",
    grid: { top: 18, left: 16, right: 56, bottom: 72 },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      backgroundColor: t.bgSurface,
      borderColor: t.borderDefault,
      textStyle: { color: t.textPrimary, fontSize: 12 },
      formatter: (params: unknown) => {
        const b = buckets[firstIndex(params)];
        if (!b) return "";
        const commits = translate(language, "commitsColumn");
        return `
          <div style="font-weight:600;margin-bottom:4px">${formatShortDate(b.timestamp)}</div>
          <div>${commits}: <b>${formatCount(b.commits)}</b></div>
          <div style="color:${t.statAdd}">++ ${formatCount(b.additions)}</div>
          <div style="color:${t.statDel}">-- ${formatCount(b.deletions)}</div>
        `;
      },
    },
    xAxis: {
      type: "category",
      data: buckets.map((b) => formatAxisMonth(b.timestamp)),
      axisLine: { lineStyle: { color: t.borderDefault } },
      axisTick: { show: false },
      axisLabel: { color: t.textMuted, fontSize: 11 },
      splitLine: { show: true, lineStyle: { color: t.borderDefault, type: "dashed" } },
    },
    yAxis: {
      type: "value",
      position: "right",
      name: translate(language, "chartAxisContributions"),
      nameLocation: "middle",
      nameGap: 40,
      nameRotate: -90,
      nameTextStyle: { color: t.textMuted, fontSize: 11 },
      axisLabel: { color: t.textMuted, fontSize: 11 },
      splitLine: { show: true, lineStyle: { color: t.borderDefault, type: "dashed" } },
    },
    dataZoom: [
      {
        type: "slider",
        xAxisIndex: 0,
        start: startPercent,
        end: endPercent,
        height: 36,
        bottom: 8,
        borderColor: t.borderDefault,
        backgroundColor: t.bgCanvas,
        fillerColor: withAlpha(accent, 0.18),
        dataBackground: {
          lineStyle: { color: accent, width: 1 },
          areaStyle: { color: withAlpha(accent, 0.14) },
        },
        selectedDataBackground: {
          lineStyle: { color: t.accentSolidHover, width: 1.5 },
          areaStyle: { color: withAlpha(t.accentSolidHover, 0.25) },
        },
        handleStyle: { color: t.borderStrong, borderColor: t.textMuted },
        textStyle: { color: t.textMuted, fontSize: 10 },
      },
    ],
    series: [
      {
        type: "bar",
        data: buckets.map((b) => bucketVal(b, metric)),
        itemStyle: { color: accent, borderRadius: [2, 2, 0, 0] },
        barMaxWidth: 14,
      },
    ],
  };
}

export function buildMiniChartOption(
  buckets: TimeBucket[],
  series: number[],
  sharedMaxY: number,
  metric: MetricType,
  language: string | undefined
): EChartsOption {
  const t = chartTokens();
  const yMax = Math.max(1, sharedMaxY);

  return {
    animationDuration: prefersReducedMotion() ? 0 : 180,
    backgroundColor: "transparent",
    grid: { top: 10, left: 28, right: 44, bottom: 26 },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      backgroundColor: t.bgSurface,
      borderColor: t.borderDefault,
      textStyle: { color: t.textPrimary, fontSize: 11 },
      formatter: (params: unknown) => {
        const idx = firstIndex(params);
        const b = buckets[idx];
        const val = series[idx] ?? 0;
        if (!b) return "";
        return `<div><b>${formatShortDate(b.timestamp)}</b></div><div>${metricLabel(language, metric)}: <b>${formatCount(val)}</b></div>`;
      },
    },
    xAxis: {
      type: "category",
      data: buckets.map((b) => formatAxisMonth(b.timestamp)),
      axisLine: { lineStyle: { color: t.borderDefault } },
      axisTick: { show: false },
      axisLabel: { color: t.textMuted, fontSize: 10, hideOverlap: true },
      splitLine: { show: true, lineStyle: { color: t.borderDefault, type: "dashed" } },
    },
    yAxis: {
      type: "value",
      position: "right",
      min: 0,
      max: yMax,
      splitNumber: 3,
      name: translate(language, "chartAxisContributions"),
      nameLocation: "middle",
      nameGap: 32,
      nameRotate: -90,
      nameTextStyle: { color: t.textMuted, fontSize: 10 },
      axisLabel: { color: t.textMuted, fontSize: 10 },
      splitLine: { show: true, lineStyle: { color: t.borderDefault, type: "dashed" } },
    },
    series: [
      {
        type: "bar",
        data: series,
        itemStyle: { color: t.accent, borderRadius: [2, 2, 0, 0] },
        barMaxWidth: 12,
      },
    ],
  };
}

export function buildLanguageChartOption(langs: LanguageStat[]): EChartsOption {
  const top = langs.slice(0, 10);
  const t = chartTokens();

  return {
    animationDuration: prefersReducedMotion() ? 0 : 200,
    backgroundColor: "transparent",
    grid: { top: 8, left: 96, right: 48, bottom: 16 },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      backgroundColor: t.bgSurface,
      borderColor: t.borderDefault,
      textStyle: { color: t.textPrimary, fontSize: 12 },
    },
    xAxis: {
      type: "value",
      axisLabel: { color: t.textMuted, fontSize: 11 },
      splitLine: { lineStyle: { color: t.borderDefault, type: "dashed" } },
    },
    yAxis: {
      type: "category",
      inverse: true,
      data: top.map((l) => l.language),
      axisLabel: { color: t.textPrimary, fontSize: 11 },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        type: "bar",
        data: top.map((l) => l.additions + l.deletions),
        itemStyle: { color: t.accent, borderRadius: [0, 3, 3, 0] },
        barMaxWidth: 18,
      },
    ],
  };
}
