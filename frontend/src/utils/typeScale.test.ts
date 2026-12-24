import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const srcDir = resolve(here, "..");

/** Files allowed to use sizes outside the three-step scale. */
const POSTER_TEMPLATE = "WrappedModal.tsx";

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

describe("type scale", () => {
  it("uses only 2xs / xs / lg outside the Wrapped poster", () => {
    const offenders: string[] = [];
    for (const file of walk(srcDir)) {
      if (file.endsWith(POSTER_TEMPLATE)) continue;
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/\btext-(sm|base|xl|2xl|3xl|4xl)\b/g)) {
        offenders.push(`${file.slice(srcDir.length + 1)}: ${match[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("defines the three steps in index.css", () => {
    const css = readFileSync(resolve(srcDir, "index.css"), "utf8");
    expect(css).toContain("--text-2xs: 0.6875rem;");
    expect(css).toContain("--text-xs: 0.8125rem;");
    expect(css).toContain("--text-lg: 1.125rem;");
  });
});
