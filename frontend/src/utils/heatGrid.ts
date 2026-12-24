/**
 * Arrow-key maths for a 7-row (day) × N-column (week) heatmap laid out
 * column-major: vertical keys move by a day, horizontal keys by a week.
 * Used with roving tabindex so a 365-cell year heatmap costs one tab stop.
 */
export const HEAT_GRID_ROWS = 7;

export function nextHeatIndex(current: number, key: string, total: number): number | null {
  let next: number;
  switch (key) {
    case "ArrowUp":
      next = current - 1;
      break;
    case "ArrowDown":
      next = current + 1;
      break;
    case "ArrowLeft":
      next = current - HEAT_GRID_ROWS;
      break;
    case "ArrowRight":
      next = current + HEAT_GRID_ROWS;
      break;
    case "Home":
      next = 0;
      break;
    case "End":
      next = total - 1;
      break;
    default:
      return null;
  }
  if (total <= 0) return null;
  return Math.max(0, Math.min(total - 1, next));
}

/**
 * Five-step heat scale, driven by the --heat-0..4 tokens so the heatmap
 * follows the active theme instead of GitHub's hardcoded green ramp.
 * Duplicated verbatim in TeamInsightsPanel, ProfileView and UnifiedProfileView.
 */
export function heatCellColor(value: number, maxValue: number): string {
  if (value <= 0 || maxValue <= 0) return "var(--bg-elevated)";
  if (maxValue <= 4) {
    if (value === 1) return "var(--heat-1)";
    if (value === 2) return "var(--heat-2)";
    if (value === 3) return "var(--heat-3)";
    return "var(--heat-4)";
  }
  const ratio = value / maxValue;
  if (ratio <= 0.25) return "var(--heat-1)";
  if (ratio <= 0.5) return "var(--heat-2)";
  if (ratio <= 0.75) return "var(--heat-3)";
  return "var(--heat-4)";
}
