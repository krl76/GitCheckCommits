/**
 * Bridge between the CSS custom properties (owned by src/utils/themes.ts) and
 * APIs that cannot resolve var(): ECharts draws on <canvas>, and html-to-image
 * needs concrete colours. Everything reads the live values from
 * document.documentElement, so a theme switch is picked up on the next read.
 */

export interface ChartTokens {
  bgCanvas: string;
  bgSurface: string;
  bgElevated: string;
  borderDefault: string;
  borderStrong: string;
  borderControl: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSolid: string;
  accentSolidHover: string;
  accentFg: string;
  statAdd: string;
  statDel: string;
  statWarn: string;
  heat0: string;
  heat1: string;
  heat2: string;
  heat3: string;
  heat4: string;
}

/** Dark preset values: used when the document has no tokens (SSR, jsdom without a theme). */
const FALLBACK: ChartTokens = {
  bgCanvas: "#0c0d0e",
  bgSurface: "#141618",
  bgElevated: "#1a1d20",
  borderDefault: "#24282c",
  borderStrong: "#4f5358",
  borderControl: "#5d636b",
  textPrimary: "#e6edf3",
  textSecondary: "#b9c1c9",
  textMuted: "#8b949e",
  accent: "#5ad4e0",
  accentSolid: "#12626e",
  accentSolidHover: "#17798a",
  accentFg: "#ffffff",
  statAdd: "#4fc97f",
  statDel: "#f87171",
  statWarn: "#e0b04a",
  heat0: "#1a1d20",
  heat1: "#123c46",
  heat2: "#17596a",
  heat3: "#1f7f96",
  heat4: "#5ad4e0",
};

const VAR_BY_KEY: Record<keyof ChartTokens, string> = {
  bgCanvas: "--bg-canvas",
  bgSurface: "--bg-surface",
  bgElevated: "--bg-elevated",
  borderDefault: "--border-default",
  borderStrong: "--border-strong",
  borderControl: "--border-control",
  textPrimary: "--text-primary",
  textSecondary: "--text-secondary",
  textMuted: "--text-muted",
  accent: "--accent",
  accentSolid: "--accent-solid",
  accentSolidHover: "--accent-solid-hover",
  accentFg: "--accent-fg",
  statAdd: "--stat-add",
  statDel: "--stat-del",
  statWarn: "--stat-warn",
  heat0: "--heat-0",
  heat1: "--heat-1",
  heat2: "--heat-2",
  heat3: "--heat-3",
  heat4: "--heat-4",
};

let cache: ChartTokens | null = null;

/** Called by applyThemeToDocument: the inline custom properties just changed. */
export function invalidateTokenCache(): void {
  cache = null;
}

/** Resolved value of a single token, e.g. cssVar("--accent"). */
export function cssVar(name: string): string {
  if (typeof document === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/**
 * Categorical palette for language / profile breakdowns. Replaces the four
 * hand-rolled hex arrays that used to live in ProfileView, UnifiedProfileView,
 * ProfileCompareView and WrappedModal.
 */
export function categoryPalette(): string[] {
  const t = chartTokens();
  return [t.accent, t.statAdd, t.statWarn, t.statDel, t.accentSolidHover, t.textSecondary, t.textMuted, t.borderStrong];
}

/** Colour for the n-th category; wraps around the palette. */
export function categoryColor(index: number): string {
  const palette = categoryPalette();
  return palette[index % palette.length];
}

/**
 * Alpha-composited colour for canvas APIs (ECharts fillers, handles).
 * Tokens are hex in practice; anything else falls back to the input unchanged.
 */
export function withAlpha(color: string, alpha: number): string {
  const hex = color.trim().replace(/^#/, "");
  const full = hex.length === 3 || hex.length === 4 ? hex.split("").map((c) => c + c).join("") : hex;
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(full)) return color;
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function chartTokens(): ChartTokens {
  if (cache) return cache;
  const style = typeof document === "undefined" ? null : getComputedStyle(document.documentElement);
  const out = {} as ChartTokens;
  for (const key of Object.keys(VAR_BY_KEY) as Array<keyof ChartTokens>) {
    const live = style?.getPropertyValue(VAR_BY_KEY[key]).trim() ?? "";
    out[key] = live || FALLBACK[key];
  }
  cache = out;
  return out;
}
