import { init, use } from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { DataZoomSliderComponent, GridComponent, LegendComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

/*
  Only the pieces this app renders are registered, so the echarts chunk stays
  as small as it can be. This module is loaded through a dynamic import from
  EChartBox, never from the entry chunk.
*/
use([BarChart, LineChart, GridComponent, TooltipComponent, DataZoomSliderComponent, LegendComponent, CanvasRenderer]);

export { init };
