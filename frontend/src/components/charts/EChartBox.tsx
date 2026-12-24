import { useEffect, useRef } from "react";
import type { ECharts } from "echarts/core";
import type { EChartsOption } from "echarts";

interface EChartBoxProps {
  option: EChartsOption;
  className?: string;
  /** One-line description of what the chart shows, read by screen readers. */
  label?: string;
  onDataZoom?: (startPercent: number, endPercent: number) => void;
  onInstance?: (inst: ECharts | null) => void;
  onClick?: (params: unknown) => void;
}

/*
  echarts (556 kB) is the single heaviest dependency and is only needed once a
  chart actually mounts, so the runtime lives behind a dynamic import
  (./echartsRuntime) instead of sitting in the initial bundle. The module also
  registers only the chart types / components this app uses.
*/
function applyOption(chart: ECharts, option: EChartsOption, seriesCountRef: { current: number }) {
  /*
    setOption(notMerge: true) rebuilt the whole chart on every option change,
    throwing away the transition animation. Merging keeps the chart instance
    alive and animates between states; the series list is replaced outright
    only when its length changes (e.g. comparing 2 profiles vs 3), otherwise a
    dropped series would linger in the chart.
  */
  const nextSeriesCount = Array.isArray(option.series) ? option.series.length : 0;
  const seriesChanged = nextSeriesCount !== seriesCountRef.current;
  seriesCountRef.current = nextSeriesCount;
  chart.setOption(option, seriesChanged ? { notMerge: false, replaceMerge: ["series"] } : { notMerge: false });
}

export function EChartBox({ option, className = "w-full h-64", label, onDataZoom, onInstance, onClick }: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<ECharts | null>(null);
  const seriesCountRef = useRef(0);
  const optionRef = useRef(option);
  optionRef.current = option;
  const zoomCbRef = useRef(onDataZoom);
  zoomCbRef.current = onDataZoom;
  const instanceCbRef = useRef(onInstance);
  instanceCbRef.current = onInstance;
  const clickCbRef = useRef(onClick);
  clickCbRef.current = onClick;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let disposed = false;
    let chart: ECharts | null = null;
    let ro: ResizeObserver | null = null;

    const handleZoom = (evt: unknown) => {
      const e = evt as { start?: number; end?: number; batch?: Array<{ start: number; end: number }> };
      const start = e.batch?.[0]?.start ?? e.start;
      const end = e.batch?.[0]?.end ?? e.end;
      if (typeof start === "number" && typeof end === "number") {
        zoomCbRef.current?.(start, end);
      }
    };
    const handleClick = (params: unknown) => {
      clickCbRef.current?.(params);
    };

    void import("./echartsRuntime")
      .then(({ init }) => {
        // The component may unmount while the chunk is still loading.
        if (disposed || !el.isConnected) return;
        chart = init(el, undefined, { renderer: "canvas" });
        instanceRef.current = chart;
        seriesCountRef.current = 0;
        chart.on("datazoom", handleZoom);
        chart.on("click", handleClick);
        // Apply whatever option is current now: it may have changed while the
        // echarts chunk was being fetched.
        applyOption(chart, optionRef.current, seriesCountRef);
        instanceCbRef.current?.(chart);

        ro = new ResizeObserver(() => chart?.resize());
        ro.observe(el);
      })
      .catch(() => {
        // Chart runtime failed to load — the rest of the screen still works.
      });

    return () => {
      disposed = true;
      ro?.disconnect();
      if (chart) {
        chart.off("datazoom", handleZoom);
        chart.off("click", handleClick);
        chart.dispose();
      }
      instanceRef.current = null;
      instanceCbRef.current?.(null);
    };
  }, []);

  useEffect(() => {
    const chart = instanceRef.current;
    if (!chart) return;
    applyOption(chart, option, seriesCountRef);
  }, [option]);

  /* ECharts paints into a <canvas>: without a role and a name it is invisible
     to assistive tech. The caller passes a one-line summary of the chart. */
  return (
    <div
      ref={containerRef}
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
    />
  );
}
