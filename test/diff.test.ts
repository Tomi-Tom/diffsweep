import { describe, it, expect } from "vitest";
import { parseDiff } from "../src/diff.js";

const SAMPLE = `diff --git a/src/app.ts b/src/app.ts
index 1111111..2222222 100644
--- a/src/app.ts
+++ b/src/app.ts
@@ -10,3 +10,5 @@ export function run() {
   const x = 1;
+  console.log(x);
+  return x;
   // unchanged
-  const old = 2;
@@ -40,0 +42,1 @@
+  debugger;
diff --git a/data.bin b/data.bin
index 0000000..3333333 100644
Binary files /dev/null and b/data.bin differ
`;

describe("parseDiff", () => {
  it("extracts added lines with correct new-file line numbers", () => {
    const files = parseDiff(SAMPLE);
    const app = files.find((f) => f.path === "src/app.ts")!;
    expect(app).toBeDefined();
    expect(app.added.map((l) => [l.line, l.text])).toEqual([
      [11, "  console.log(x);"],
      [12, "  return x;"],
      [42, "  debugger;"],
    ]);
    expect(app.addedCount).toBe(3);
  });

  it("flags binary files and records no added lines for them", () => {
    const files = parseDiff(SAMPLE);
    const bin = files.find((f) => f.path === "data.bin")!;
    expect(bin.binary).toBe(true);
    expect(bin.added).toHaveLength(0);
  });

  it("ignores removed lines for line counting", () => {
    const files = parseDiff(SAMPLE);
    const app = files.find((f) => f.path === "src/app.ts")!;
    // The removed "const old = 2;" must not appear.
    expect(app.added.some((l) => l.text.includes("const old"))).toBe(false);
  });

  it("handles an empty diff", () => {
    expect(parseDiff("")).toEqual([]);
  });

  it("resolves new path from the +++ header for renames", () => {
    const diff = `diff --git a/old.ts b/new.ts
similarity index 90%
rename from old.ts
rename to new.ts
--- a/old.ts
+++ b/new.ts
@@ -1,0 +1,1 @@
+const added = true;
`;
    const files = parseDiff(diff);
    expect(files[0]!.path).toBe("new.ts");
    expect(files[0]!.added[0]!.line).toBe(1);
  });
});
