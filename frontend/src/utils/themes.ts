import { invalidateTokenCache } from "./tokens";

export type ThemeId =
  | "dark"
  | "light"
  | "nord"
  | "dracula"
  | "tokyo-night"
  | "solarized-dark"
  | "custom"
  | "system";

/**
 * Full colour contract. Every field maps 1:1 to a CSS custom property
 * (see CSS_VAR_BY_KEY) and is the only place a colour may be defined.
 * Components reference var(--…) instead of hex literals.
 */
export interface CustomThemeColors {
  /* surfaces */
  bgCanvas: string;
  bgSurface: string;
  bgElevated: string;
  /* borders: default = decorative hairline, control = control boundary (>=3:1) */
  borderDefault: string;
  borderStrong: string;
  borderControl: string;
  /* text */
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  /* accent: --accent is for text/links/focus, --accent-solid is a fill */
  accent: string;
  accentSolid: string;
  accentSolidHover: string;
  accentFg: string;
  /* inline links: GitHub keeps links blue even when the accent is green */
  link: string;
  /* data semantics */
  statAdd: string;
  statDel: string;
  statWarn: string;
  /* provider marks */
  providerGithub: string;
  providerGitlab: string;
}

export interface ThemePreset {
  id: Exclude<ThemeId, "custom" | "system">;
  label: string;
  colorScheme: "dark" | "light";
  colors: CustomThemeColors;
}

/** Keys a user or preset must provide; everything else is derived from these. */
type CoreColors = Pick<
  CustomThemeColors,
  | "bgCanvas"
  | "bgSurface"
  | "bgElevated"
  | "borderDefault"
  | "textPrimary"
  | "textMuted"
  | "accentSolid"
  | "accentSolidHover"
  | "statAdd"
  | "statDel"
>;

type CoreSeed = CoreColors & Partial<CustomThemeColors>;

/** All 18 keys, in the order they are written to the document. */
const COLOR_KEYS: (keyof CustomThemeColors)[] = [
  "bgCanvas",
  "bgSurface",
  "bgElevated",
  "borderDefault",
  "borderStrong",
  "borderControl",
  "textPrimary",
  "textSecondary",
  "textMuted",
  "accent",
  "accentSolid",
  "accentSolidHover",
  "accentFg",
  "link",
  "statAdd",
  "statDel",
  "statWarn",
  "providerGithub",
  "providerGitlab",
];

/** Keys written by earlier versions — accepted on read, never written back. */
const LEGACY_KEY_ALIASES: Record<string, keyof CustomThemeColors> = {
  accentBar: "accentSolid",
  accentBarHover: "accentSolidHover",
};

export const CSS_VAR_BY_KEY: Record<keyof CustomThemeColors, string> = {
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
  link: "--link",
  statAdd: "--stat-add",
  statDel: "--stat-del",
  statWarn: "--stat-warn",
  providerGithub: "--provider-github",
  providerGitlab: "--provider-gitlab",
};

function isValidHex(value: unknown): value is string {
  return typeof value === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value.trim());
}

function expandHex(hex: string): string {
  const clean = hex.trim().slice(1);
  if (clean.length === 3) {
    return `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`;
  }
  return `#${clean}`;
}

function channels(hex: string): [number, number, number] {
  const full = expandHex(hex).slice(1);
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

function toHex(r: number, g: number, b: number): string {
  const part = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => v / 255);
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** WCAG 2.x contrast ratio between two opaque colours. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** sRGB mix: t=0 returns a, t=1 returns b. */
function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = channels(a);
  const [br, bg, bb] = channels(b);
  return toHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

/** Contrast of a colour against the worst of the surfaces it can land on. */
function worstContrast(fg: string, surfaces: string[]): number {
  return Math.min(...surfaces.map((bg) => contrastRatio(fg, bg)));
}

/**
 * Nudge a colour away from the surfaces until it reaches minRatio on the
 * worst of them (a token that only passes on the canvas is not accessible:
 * cards sit on --bg-surface, popovers on --bg-elevated). Derived tokens use
 * this so custom themes (where the user only picks 10 colours) still land on
 * accessible values.
 */
function ensureContrast(fg: string, surfaces: string[], minRatio: number, colorScheme: "dark" | "light"): string {
  if (worstContrast(fg, surfaces) >= minRatio) return expandHex(fg);
  const target = colorScheme === "dark" ? "#ffffff" : "#000000";
  for (let step = 1; step <= 100; step++) {
    const candidate = mix(fg, target, step / 100);
    if (worstContrast(candidate, surfaces) >= minRatio) return candidate;
  }
  return target;
}

/** Readable foreground for a filled control. */
export function pickForeground(fill: string): string {
  return contrastRatio(fill, "#ffffff") >= contrastRatio(fill, "#000000") ? "#ffffff" : "#000000";
}

function finalize(seed: CoreSeed, colorScheme: "dark" | "light"): CustomThemeColors {
  const { bgCanvas, bgSurface, bgElevated, borderDefault, textPrimary, textMuted } = seed;
  const { accentSolid, accentSolidHover } = seed;
  /* derived colours must hold on all three surfaces, not just the canvas */
  const surfaces = [bgCanvas, bgSurface, bgElevated];
  const accent = seed.accent ?? ensureContrast(accentSolid, surfaces, 4.5, colorScheme);
  return {
    bgCanvas,
    bgSurface,
    bgElevated,
    borderDefault,
    borderStrong: seed.borderStrong ?? mix(borderDefault, textPrimary, 0.22),
    borderControl: seed.borderControl ?? ensureContrast(mix(borderDefault, textMuted, 0.55), surfaces, 3, colorScheme),
    textPrimary,
    textSecondary: seed.textSecondary ?? ensureContrast(mix(textPrimary, textMuted, 0.5), surfaces, 4.5, colorScheme),
    textMuted,
    accent,
    accentSolid,
    accentSolidHover,
    accentFg: seed.accentFg ?? pickForeground(accentSolid),
    link: seed.link ?? accent,
    statAdd: ensureContrast(seed.statAdd, surfaces, 4.5, colorScheme),
    statDel: ensureContrast(seed.statDel, surfaces, 4.5, colorScheme),
    statWarn: ensureContrast(
      seed.statWarn ?? (colorScheme === "dark" ? "#d29922" : "#7d4e00"),
      surfaces,
      4.5,
      colorScheme
    ),
    providerGithub: ensureContrast(
      seed.providerGithub ?? (colorScheme === "dark" ? "#9BA7B2" : "#4A5560"),
      surfaces,
      4.5,
      colorScheme
    ),
    providerGitlab: ensureContrast(
      seed.providerGitlab ?? (colorScheme === "dark" ? "#d29922" : "#7d4e00"),
      surfaces,
      4.5,
      colorScheme
    ),
  };
}

/** The 10 core colours of the dark preset — fallback when parsing custom themes. */
/*
  GitHub Primer neutrals are blue-grey, not green-tinted: #0d1117 canvas,
  #161b22 subtle surface, #30363d hairline. The green lives on the primary
  button (#238636) and in the success/diff colours only; links and focus are
  blue (#58a6ff / #0969da). These are the values the real product ships.
*/
const DARK_CORE: CoreColors = {
  bgCanvas: "#0d1117",
  bgSurface: "#161b22",
  bgElevated: "#21262d",
  borderDefault: "#30363d",
  textPrimary: "#e6edf3",
  textMuted: "#8b949e",
  accentSolid: "#238636",
  accentSolidHover: "#2ea043",
  statAdd: "#3fb950",
  statDel: "#f85149",
};

const LIGHT_CORE: CoreColors = {
  bgCanvas: "#ffffff",
  bgSurface: "#f6f8fa",
  bgElevated: "#f3f5f7",
  borderDefault: "#d0d7de",
  textPrimary: "#1f2328",
  textMuted: "#57606a",
  accentSolid: "#1f883d",
  accentSolidHover: "#1a7f37",
  statAdd: "#1a7f37",
  statDel: "#cf222e",
};

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "dark",
    label: "GitHub Dark",
    colorScheme: "dark",
    /* blue for text/focus and links, green only for the filled primary action */
    colors: finalize(
      {
        ...DARK_CORE,
        borderStrong: "#3d444d",
        borderControl: "#6e7681",
        textSecondary: "#c9d1d9",
        accent: "#58a6ff",
        link: "#58a6ff",
        statWarn: "#d29922",
      },
      "dark"
    ),
  },
  {
    id: "light",
    label: "GitHub Light",
    colorScheme: "light",
    colors: finalize(
      {
        ...LIGHT_CORE,
        borderStrong: "#afb8c1",
        borderControl: "#6e7781",
        textSecondary: "#424a53",
        accent: "#0969da",
        link: "#0969da",
        /* GitHub keeps white on the green button; black would score 0.1 higher
           but reads as a different product */
        accentFg: "#ffffff",
        statWarn: "#7d4e00",
      },
      "light"
    ),
  },
  {
    id: "nord",
    label: "Nord",
    colorScheme: "dark",
    colors: finalize(
      {
        bgCanvas: "#242933",
        bgSurface: "#2e3440",
        bgElevated: "#3b4252",
        borderDefault: "#4c566a",
        textPrimary: "#eceff4",
        textMuted: "#a5afc0",
        accentSolid: "#5e81ac",
        accentSolidHover: "#81a1c1",
        statAdd: "#a3be8c",
        statDel: "#c97980",
      },
      "dark"
    ),
  },
  {
    id: "dracula",
    label: "Dracula",
    colorScheme: "dark",
    colors: finalize(
      {
        bgCanvas: "#1e1f29",
        bgSurface: "#282a36",
        bgElevated: "#343746",
        borderDefault: "#44475a",
        textPrimary: "#f8f8f2",
        textMuted: "#9ea4c4",
        accentSolid: "#bd93f9",
        accentSolidHover: "#d1b3ff",
        statAdd: "#50fa7b",
        statDel: "#ff5555",
      },
      "dark"
    ),
  },
  {
    id: "tokyo-night",
    label: "Tokyo Night",
    colorScheme: "dark",
    colors: finalize(
      {
        bgCanvas: "#16161e",
        bgSurface: "#1a1b26",
        bgElevated: "#24283b",
        borderDefault: "#3b4261",
        textPrimary: "#c0caf5",
        textMuted: "#868fb2",
        accentSolid: "#7aa2f7",
        accentSolidHover: "#8db0ff",
        statAdd: "#9ece6a",
        statDel: "#f7768e",
      },
      "dark"
    ),
  },
  {
    id: "solarized-dark",
    label: "Solarized Dark",
    colorScheme: "dark",
    colors: finalize(
      {
        bgCanvas: "#00212b",
        bgSurface: "#002b36",
        bgElevated: "#073642",
        borderDefault: "#234a54",
        textPrimary: "#eee8d5",
        textMuted: "#8c9b9d",
        accentSolid: "#268bd2",
        accentSolidHover: "#4ba3e3",
        statAdd: "#859900",
        statDel: "#e25552",
      },
      "dark"
    ),
  },
];

export const DEFAULT_CUSTOM_THEME: CustomThemeColors = { ...THEME_PRESETS[0].colors };

/**
 * Only core keys are read from stored JSON: everything else is derived, so a
 * stored file can never pin a derived value to a stale surface colour.
 */
function coreFrom(parsed: Partial<Record<keyof CustomThemeColors, unknown>>, fallback: CoreColors): CoreSeed {
  const seed: Record<string, string> = { ...fallback };
  for (const key of Object.keys(fallback) as (keyof CoreColors)[]) {
    const val = parsed[key];
    if (isValidHex(val)) {
      seed[key] = val.trim();
    }
  }
  for (const [legacy, modern] of Object.entries(LEGACY_KEY_ALIASES)) {
    const val = parsed[legacy as keyof CustomThemeColors];
    /* a modern key always wins over its legacy alias */
    if (isValidHex(val) && !isValidHex(parsed[modern])) {
      seed[modern] = val.trim();
    }
  }
  return seed as CoreSeed;
}

export function parseCustomTheme(raw?: string): CustomThemeColors {
  if (!raw || !raw.trim()) {
    return { ...DEFAULT_CUSTOM_THEME };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<Record<keyof CustomThemeColors, unknown>>;
    const core = coreFrom(parsed, DARK_CORE);
    const colorScheme: "dark" | "light" = relativeLuminance(core.bgCanvas) > 0.5 ? "light" : "dark";
    return finalize(core, colorScheme);
  } catch {
    return { ...DEFAULT_CUSTOM_THEME };
  }
}

export function systemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function resolveTheme(
  themeId: string,
  customThemeRaw?: string
): { colors: CustomThemeColors; colorScheme: "dark" | "light" } {
  if (themeId === "system") {
    themeId = systemPrefersDark() ? "dark" : "light";
  }
  if (themeId === "custom") {
    const colors = parseCustomTheme(customThemeRaw);
    return { colors, colorScheme: relativeLuminance(colors.bgCanvas) > 0.5 ? "light" : "dark" };
  }
  const preset = THEME_PRESETS.find((p) => p.id === themeId) ?? THEME_PRESETS[0];
  return { colors: preset.colors, colorScheme: preset.colorScheme };
}

export function isDarkTheme(themeId: string, customThemeRaw?: string): boolean {
  return resolveTheme(themeId, customThemeRaw).colorScheme === "dark";
}

export function applyThemeToDocument(themeId: string, customThemeRaw?: string): void {
  const root = document.documentElement;
  const { colors, colorScheme } = resolveTheme(themeId, customThemeRaw);

  root.classList.remove("dark", "light");
  root.classList.add(colorScheme);

  for (const key of COLOR_KEYS) {
    root.style.setProperty(CSS_VAR_BY_KEY[key], colors[key]);
  }

  root.style.setProperty("--scrollbar-track", colorScheme === "light" ? colors.bgSurface : colors.bgCanvas);
  root.style.setProperty("--scrollbar-thumb", colors.borderDefault);
  root.style.setProperty("--scrollbar-thumb-hover", colors.borderStrong);
  root.style.setProperty("color-scheme", colorScheme);

  // Canvas-based consumers (ECharts, html-to-image) cache resolved colours.
  invalidateTokenCache();
}
