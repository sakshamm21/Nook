import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/styles/theme.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Extracts the variables of each theme block from theme.css. */
function themes(): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  const re = /([^{}]*)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  const light: Record<string, string> = {};
  while ((m = re.exec(css))) {
    const sel = m[1].trim();
    const vars: Record<string, string> = {};
    for (const v of m[2].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) vars[v[1]] = v[2];
    if (Object.keys(vars).length === 0) continue;
    if (sel === ":root") Object.assign(light, vars), (out.light = { ...vars });
    else if (sel.includes(":not([data-theme])")) out.system_dark = { ...vars };
    else {
      const name = /data-theme="(\w+)"/.exec(sel)?.[1];
      if (name) out[name] = { ...vars };
    }
  }
  // named themes inherit unspecified variables from :root
  for (const k of Object.keys(out)) out[k] = { ...light, ...out[k] };
  return out;
}

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function ratio(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const PAIRS: [string, string][] = [
  ["text", "bg"], ["text", "surface"], ["text", "surface2"],
  ["muted", "bg"], ["muted", "surface"],
  ["accent-base", "bg"], ["accent-base", "surface"],
  ["on-accent", "accent-base"],
  ["danger", "bg"], ["danger", "surface"], ["warn", "bg"], ["warn", "surface"],
];

describe("theme contrast (WCAG AA, 4.5:1 for text)", () => {
  const all = themes();
  it("finds every theme", () => {
    expect(Object.keys(all).sort()).toEqual(["dark", "light", "midnight", "paper", "sakura", "system_dark", "terminal"]);
  });
  for (const [name, vars] of Object.entries(all)) {
    for (const [fg, bg] of PAIRS) {
      it(`${name}: ${fg} on ${bg}`, () => {
        expect(ratio(vars[fg], vars[bg])).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
