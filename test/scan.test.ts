import { describe, it, expect } from "vitest";
import { parseDiff } from "../src/diff.js";
import { scan, isGeneratedPath } from "../src/scan.js";

const genDiff = (path: string) => `diff --git a/${path} b/${path}
--- a/${path}
+++ b/${path}
@@ -1,0 +1,1 @@
+console.log('noise'); var k = 'AKIAIOSFODNN7EXAMPLE';
`;

const DIFF = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,0 +1,4 @@
+console.log('debug');
+const ok = 1;
+// TODO: clean up
+it.only('x', () => {});
`;

describe("scan", () => {
  it("aggregates findings with correct severities", () => {
    const result = scan(parseDiff(DIFF));
    const ids = result.findings.map((f) => f.rule).sort();
    expect(ids).toContain("debug-statement");
    expect(ids).toContain("todo-marker");
    expect(ids).toContain("focused-test");
    expect(result.errorCount).toBeGreaterThanOrEqual(2); // debug + focused
    expect(result.warningCount).toBeGreaterThanOrEqual(1); // todo
  });

  it("honours inline diffsweep-ignore", () => {
    const ignored = `diff --git a/x.ts b/x.ts
--- a/x.ts
+++ b/x.ts
@@ -1,0 +1,1 @@
+console.log('x'); // diffsweep-ignore
`;
    const result = scan(parseDiff(ignored));
    expect(result.findings).toHaveLength(0);
  });

  it("supports --only filtering", () => {
    const result = scan(parseDiff(DIFF), { only: ["todo-marker"] });
    expect(result.findings.every((f) => f.rule === "todo-marker")).toBe(true);
  });

  it("supports --skip filtering", () => {
    const result = scan(parseDiff(DIFF), { skip: ["todo-marker"] });
    expect(result.findings.some((f) => f.rule === "todo-marker")).toBe(false);
  });

  it("returns a clean result for harmless diffs", () => {
    const clean = `diff --git a/x.ts b/x.ts
--- a/x.ts
+++ b/x.ts
@@ -1,0 +1,1 @@
+export const sum = (a, b) => a + b;
`;
    const result = scan(parseDiff(clean));
    expect(result.findings).toHaveLength(0);
    expect(result.errorCount).toBe(0);
  });

  it("skips line-rules on generated/vendored files by default", () => {
    for (const p of ["dist/bundle.min.js", "package-lock.json", "vendor/lib.js", "app.js.map"]) {
      expect(isGeneratedPath(p)).toBe(true);
      expect(scan(parseDiff(genDiff(p))).findings).toHaveLength(0);
    }
  });

  it("still scans generated files when defaultIgnore is disabled", () => {
    const result = scan(parseDiff(genDiff("dist/bundle.min.js")), { defaultIgnore: false });
    expect(result.findings.length).toBeGreaterThan(0);
  });

  it("does not treat normal source files as generated", () => {
    expect(isGeneratedPath("src/app.ts")).toBe(false);
    expect(scan(parseDiff(genDiff("src/app.ts"))).findings.length).toBeGreaterThan(0);
  });

  it("reports correct line numbers in findings", () => {
    const result = scan(parseDiff(DIFF));
    const debug = result.findings.find((f) => f.rule === "debug-statement")!;
    expect(debug.line).toBe(1);
    const focused = result.findings.find((f) => f.rule === "focused-test")!;
    expect(focused.line).toBe(4);
  });
});
