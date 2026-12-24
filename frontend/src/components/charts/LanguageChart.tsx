import { useMemo } from "react";
import type { LanguageStat } from "../../api/types";
import { buildLanguageChartOption } from "../../utils/chartOptions";
import { translate } from "../../i18n";
import { EChartBox } from "./EChartBox";

export function LanguageChart({ langs }: { langs: LanguageStat[] }) {
  const option = useMemo(() => buildLanguageChartOption(langs), [langs]);
  return <EChartBox option={option} label={translate(undefined, "topLanguagesLabel")} className="w-full h-[240px]" />;
}
