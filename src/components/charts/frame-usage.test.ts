import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

// Charts go through ChartFrame (toolbar, zoom, fullscreen, phone height). Only the frame and the
// EChart definition may render a bare <EChart>.
export function rendersBareEChart(source: string): boolean {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  return /<EChart[\s>/]/.test(code);
}

const SRC = join(__dirname, "..", "..");
const ALLOWED = new Set([
  "components/charts/echart.tsx",
  "components/charts/chart-frame.tsx",
  "components/charts/frame-usage.test.ts",
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("rendersBareEChart", () => {
  it("reports a bare <EChart>", () => {
    expect(rendersBareEChart("return <EChart option={o} height={1} />;")).toBe(true);
  });

  it("ignores EChart in comments", () => {
    expect(rendersBareEChart("// <EChart option={o} />\n/* <EChart\n option={o} /> */\nconst a = 1;")).toBe(false);
  });
});

describe("chart frame usage", () => {
  it("renders every chart through ChartFrame", () => {
    const offenders = sourceFiles(SRC)
      .map((path) => relative(SRC, path).split(sep).join("/"))
      .filter((path) => !ALLOWED.has(path))
      .filter((path) => rendersBareEChart(readFileSync(join(SRC, path), "utf8")));
    expect(offenders, `Render these through ChartFrame, not a bare <EChart>: ${offenders.join(", ")}`).toEqual([]);
  });
});
