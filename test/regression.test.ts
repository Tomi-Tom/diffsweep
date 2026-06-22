import { describe, it, expect } from "vitest";
import { isSafeRef } from "../src/git.js";
import { rulesById } from "../src/rules/index.js";
import type { AddedLine } from "../src/types.js";

const ln = (text: string): AddedLine => ({ file: "f.ts", line: 1, text });

describe("isSafeRef (arg-injection guard)", () => {
  it.each(["main", "origin/main", "HEAD~2", "v1.2.3", "feature/foo-bar", "a1b2c3d", "release/2026.06"])(
    "accepts legitimate ref %s",
    (r) => expect(isSafeRef(r)).toBe(true),
  );
  it.each(["--output=/tmp/x", "-p", "--stat", "; rm -rf /", "a b", "$(whoami)", ""])(
    "rejects dangerous ref %s",
    (r) => expect(isSafeRef(r)).toBe(false),
  );
});

describe("hardcoded-secret: sk- false-positive tightening", () => {
  const rule = rulesById().get("hardcoded-secret")!;
  const hit = (t: string) => Boolean(rule.check?.(ln(t), { path: "f", added: [], addedCount: 0, binary: false }));

  it("ignores short resource slugs starting with sk-", () => {
    expect(hit("const path = 'sk-toolkit-eu-west-1-icons'")).toBe(false);
  });
  it("still flags a real long OpenAI-style key", () => {
    expect(hit("const k = 'sk-proj-aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789abcd'")).toBe(true);
  });
});
