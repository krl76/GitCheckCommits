import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const srcDir = resolve(here, "..");

/** The exported poster template draws its own type and radii. */
const POSTER_TEMPLATE = "WrappedModal.tsx";

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

function sources() {
  return walk(srcDir)
    .filter((f) => !f.endsWith(POSTER_TEMPLATE))
    .map((f) => ({ name: f.slice(srcDir.length + 1), text: readFileSync(f, "utf8") }));
}

/** Every opening tag of the given element, with its full attribute text. */
function tags(text: string, element: string): string[] {
  const out: string[] = [];
  let idx = 0;
  while ((idx = text.indexOf(`<${element}`, idx)) !== -1) {
    let i = idx + element.length + 1;
    let end = -1;
    while (i < text.length) {
      if (text[i] === ">" && text[i - 1] !== "=") {
        end = i;
        break;
      }
      i++;
    }
    if (end === -1) break;
    out.push(text.slice(idx, end + 1));
    idx = end + 1;
  }
  return out;
}

function className(tag: string): string {
  const m = tag.match(/className=(?:"([^"]*)"|\{\s*\x60([\s\S]*?)\x60\s*\})/);
  return m ? (m[1] ?? m[2] ?? "") : "";
}

describe("design system", () => {
  it("renders every dropdown through the shared Select", () => {
    const offenders = sources()
      .filter((s) => s.name !== "components/common/Select.tsx")
      .filter((s) => /<select[\s>]/.test(s.text))
      .map((s) => s.name);
    expect(offenders).toEqual([]);
  });

  it("does not draw pills: a badge is text, not a rounded box", () => {
    const offenders: string[] = [];
    for (const s of sources()) {
      for (const m of s.text.matchAll(/className=(?:"([^"]*)"|\{\s*\x60([\s\S]*?)\x60\s*\})/g)) {
        const cls = m[1] ?? m[2] ?? "";
        if (/rounded-full/.test(cls) && /\bpx-\d/.test(cls) && /\bpy-\d/.test(cls)) {
          offenders.push(`${s.name}: ${cls.slice(0, 80)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("sizes buttons by min-height, never by vertical padding", () => {
    const offenders: string[] = [];
    for (const s of sources()) {
      for (const tag of tags(s.text, "button")) {
        const cls = className(tag);
        if (/\bpy-\d/.test(cls)) offenders.push(`${s.name}: ${cls.slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("keeps the radius scale to 0 / 4 / 6 / 8 px", () => {
    const offenders: string[] = [];
    for (const s of sources()) {
      for (const m of s.text.matchAll(/\brounded-(xl|2xl|3xl)\b/g)) {
        offenders.push(`${s.name}: ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
