import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { THEME_PRESETS, contrastRatio, parseCustomTheme, type CustomThemeColors } from "./themes";

const AA_TEXT = 4.5;
const AA_CONTROL = 3;

function checkPairs(colors: CustomThemeColors, label: string) {
  const surfaces = { canvas: colors.bgCanvas, surface: colors.bgSurface, elevated: colors.bgElevated };
  const problems: string[] = [];

  for (const [name, surface] of Object.entries(surfaces)) {
    for (const key of ["textPrimary", "textSecondary", "textMuted"] as const) {
      const ratio = contrastRatio(colors[key], surface);
      if (ratio < AA_TEXT) {
        problems.push(`${label}: ${key} ${colors[key]} on ${name} ${surface} = ${ratio.toFixed(2)} (< ${AA_TEXT})`);
      }
    }
  }

  /* accent and data colours are used as text on every surface, not just the canvas */
  const textTokens = [
    ["accent", colors.accent],
    ["link", colors.link],
    ["statAdd", colors.statAdd],
    ["statDel", colors.statDel],
    ["statWarn", colors.statWarn],
  ] as const;
  for (const [name, surface] of Object.entries(surfaces)) {
    for (const [key, value] of textTokens) {
      const ratio = contrastRatio(value, surface);
      if (ratio < AA_TEXT) {
        problems.push(`${label}: ${key} ${value} on ${name} ${surface} = ${ratio.toFixed(2)} (< ${AA_TEXT})`);
      }
    }
  }

  const fgRatio = contrastRatio(colors.accentFg, colors.accentSolid);
  if (fgRatio < AA_TEXT) {
    problems.push(`${label}: accentFg ${colors.accentFg} on accentSolid ${colors.accentSolid} = ${fgRatio.toFixed(2)}`);
  }

  /* control boundaries sit on cards and popovers, not only on the canvas */
  for (const [name, surface] of Object.entries(surfaces)) {
    const controlRatio = contrastRatio(colors.borderControl, surface);
    if (controlRatio < AA_CONTROL) {
      problems.push(
        `${label}: borderControl ${colors.borderControl} on ${name} ${surface} = ${controlRatio.toFixed(2)} (< ${AA_CONTROL})`
      );
    }
  }

  return problems;
}

const SYNCED_PROPS: [keyof CustomThemeColors, string][] = [
  ["bgCanvas", "--bg-canvas"],
  ["bgSurface", "--bg-surface"],
  ["bgElevated", "--bg-elevated"],
  ["borderDefault", "--border-default"],
  ["borderStrong", "--border-strong"],
  ["borderControl", "--border-control"],
  ["textPrimary", "--text-primary"],
  ["textSecondary", "--text-secondary"],
  ["textMuted", "--text-muted"],
  ["accent", "--accent"],
  ["accentSolid", "--accent-solid"],
  ["accentSolidHover", "--accent-solid-hover"],
  ["accentFg", "--accent-fg"],
  ["link", "--link"],
  ["statAdd", "--stat-add"],
  ["statDel", "--stat-del"],
  ["statWarn", "--stat-warn"],
];

function cssBlock(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return "";
  return css.slice(start, css.indexOf("}", start));
}

function drift(block: string, colors: CustomThemeColors): string[] {
  return SYNCED_PROPS.map(([key, prop]) => {
    const match = block.match(new RegExp(`${prop}:\\s*([^;]+);`));
    const actual = match?.[1]?.trim();
    return actual?.toLowerCase() === colors[key].toLowerCase()
      ? null
      : `${prop}: css=${actual ?? "MISSING"} preset=${colors[key]}`;
  }).filter((x): x is string => x !== null);
}

describe("theme contrast", () => {
  it.each(THEME_PRESETS.map((p) => [p.id, p] as const))("preset %s meets WCAG AA", (_id, preset) => {
    expect(checkPairs(preset.colors, preset.id)).toEqual([]);
  });

  it("derives AA-safe tokens from the core colours a custom theme supplies", () => {
    const custom = parseCustomTheme(
      JSON.stringify({
        bgCanvas: "#fafafa",
        bgSurface: "#f0f0f0",
        bgElevated: "#e6e6e6",
        borderDefault: "#d0d0d0",
        textPrimary: "#111111",
        textMuted: "#767676",
        accentBar: "#ff0088",
        statAdd: "#008800",
        statDel: "#aa0000",
      })
    );

    /* the user's own picks are preserved verbatim — the editor warns, it does not rewrite */
    expect(custom.bgCanvas).toBe("#fafafa");
    expect(custom.textMuted).toBe("#767676");
    expect(custom.accentSolid).toBe("#ff0088");

    /* everything derived is guaranteed, even though the seeds above are marginal */
    expect(contrastRatio(custom.accent, custom.bgCanvas)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrastRatio(custom.textSecondary, custom.bgCanvas)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrastRatio(custom.statWarn, custom.bgCanvas)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrastRatio(custom.accentFg, custom.accentSolid)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrastRatio(custom.borderControl, custom.bgCanvas)).toBeGreaterThanOrEqual(AA_CONTROL);
  });

  it("derives AA-safe tokens for a dark custom theme with a dark accent", () => {
    const custom = parseCustomTheme(
      JSON.stringify({
        bgCanvas: "#101010",
        bgSurface: "#181818",
        bgElevated: "#202020",
        borderDefault: "#2a2a2a",
        textPrimary: "#f0f0f0",
        textMuted: "#8a8a8a",
        accentBar: "#2233aa",
        statAdd: "#2ea043",
        statDel: "#f85149",
      })
    );

    expect(contrastRatio(custom.accent, custom.bgCanvas)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrastRatio(custom.borderControl, custom.bgCanvas)).toBeGreaterThanOrEqual(AA_CONTROL);
  });

  it("keeps index.css first-paint defaults in sync with the dark and light presets", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const css = readFileSync(resolve(here, "../index.css"), "utf8");
    const dark = THEME_PRESETS.find((p) => p.id === "dark")!;
    const light = THEME_PRESETS.find((p) => p.id === "light")!;

    expect(drift(cssBlock(css, ":root"), dark.colors)).toEqual([]);
    expect(drift(cssBlock(css, "html.light"), light.colors)).toEqual([]);
  });
});
