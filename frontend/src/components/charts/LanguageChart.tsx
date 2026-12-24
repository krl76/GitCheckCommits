import { useMemo } from "react";
import type { LanguageStat } from "../../api/types";
import { buildLanguageChartOption } from "../../utils/chartOptions";
import { EChartBox } from "./EChartBox";

export function LanguageChart({ langs }: { langs: LanguageStat[] }) {
  const option = useMemo(() => buildLanguageChartOption(langs), [langs]);
  return <EChartBox option={option} className="w-full h-[240px]" />;
}
