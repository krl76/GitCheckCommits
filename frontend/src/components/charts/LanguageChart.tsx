import { useMemo } from "react";
import type { LanguageStat } from "../../api/types";
import { buildLanguageChartOption } from "../../utils/chartOptions";
import { EChartBox } from "./EChartBox";

export function LanguageChart({ langs, isDark }: { langs: LanguageStat[]; isDark: boolean }) {
  const option = useMemo(() => buildLanguageChartOption(langs, isDark), [langs, isDark]);
  return <EChartBox option={option} className="w-full h-[240px]" />;
}
