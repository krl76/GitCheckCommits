import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/*
  Colour literals belong to exactly one place: src/utils/themes.ts (the presets)
  and src/utils/tokens.ts (the canvas fallback). Everything else reads a CSS
  variable, otherwise a custom theme cannot repaint the UI.
*/
const SRC = join(process.cwd(), "src");
const ALLOWED = new Set(["utils/themes.ts", "utils/tokens.ts"]);
const HEX = /#[0-9a-fA-F]{3,8}\b/g;

function collect(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) collect(full, out);
    else if (/\.tsx?$/.test(name) && !/\.test\./.test(name)) out.push(full);
  }
  return out;
}

describe("colour literals", () => {
  it("live only in themes.ts and tokens.ts", () => {
    const offenders: string[] = [];
    for (const file of collect(SRC)) {
      const rel = relative(SRC, file).replace(/\\/g, "/");
      if (ALLOWED.has(rel)) continue;
      const text = readFileSync(file, "utf8");
      const matches = text.match(HEX);
      if (matches) offenders.push(`${rel}: ${[...new Set(matches)].join(", ")}`);
    }
    expect(offenders).toEqual([]);
  });
});
