import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

// Colors are decided in lib/chart-theme.ts (picked from lib/material.ts). A hex color or a Tailwind palette
// class (bg-red-500) anywhere else is a color decided in the wrong place. The guard is textual: it reads
// string literals and class names, not computed colors, and its comment stripper also cuts a `//` inside a
// string to the end of its line.
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6})\b|(["'`])#[0-9a-fA-F]{3,4}\1/;
const HUES =
  "red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone";
const PALETTE_CLASS = new RegExp(
  `\\b(?:bg|text|border|fill|stroke|from|via|to|ring|outline|divide|decoration|shadow|accent|caret)-(?:${HUES})-\\d{2,3}\\b`,
);

export function colorLiterals(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const found: string[] = [];
  for (const line of code.split("\n")) {
    const hit = HEX.exec(line) ?? PALETTE_CLASS.exec(line);
    if (hit) found.push(hit[0]);
  }
  return found;
}

const SRC = join(__dirname, "..", "..");
// The palette itself, and the types generated from the Garmin OpenAPI file (its examples hold hex-like text).
const ALLOWED = new Set(["lib/chart-theme.ts", "lib/material.ts", "lib/garmin/schema.d.ts"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("colorLiterals", () => {
  it("reports a hex color", () => {
    expect(colorLiterals('const a = "#a9cbe8";')).toEqual(["#a9cbe8"]);
    expect(colorLiterals("const a = '#fff';")).toEqual(["'#fff'"]);
    expect(colorLiterals("const a = `#11223344`;")).toEqual(["#11223344"]);
  });

  it("reports a Tailwind palette class", () => {
    expect(colorLiterals('<div className="p-2 bg-red-500 text-sm" />')).toEqual(["bg-red-500"]);
    expect(colorLiterals('<div className="hover:text-emerald-600/50" />')).toEqual(["text-emerald-600"]);
  });

  it("leaves the palette utilities, the theme tokens and anchors alone", () => {
    expect(colorLiterals('<div className="bg-status-done text-muted-foreground bg-intensity-low" />')).toEqual([]);
    expect(colorLiterals('<a href="#section">go</a> <a href="#fff-anchor">go</a>')).toEqual([]);
  });

  it("ignores colors in comments", () => {
    expect(colorLiterals('// the "#a9cbe8" sky\n/* bg-red-500\n#a9cbe8 */\nconst a = 1;')).toEqual([]);
  });
});

describe("palette usage", () => {
  it("takes every color from the palette, not from a literal", () => {
    const files = sourceFiles(SRC).map((path) => relative(SRC, path).split(sep).join("/"));
    // A wrong SRC would walk nothing and pass.
    expect(files).toContain("lib/chart-theme.ts");
    const offenders = files
      .filter((path) => !ALLOWED.has(path))
      .flatMap((path) => colorLiterals(readFileSync(join(SRC, path), "utf8")).map((hit) => `${path} (${hit})`));
    expect(offenders, `Add these colors to lib/chart-theme.ts: ${offenders.join(", ")}`).toEqual([]);
  });
});
