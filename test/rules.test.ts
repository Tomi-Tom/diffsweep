import { describe, it, expect } from "vitest";
import { rulesById } from "../src/rules/index.js";
import type { AddedLine, ParsedFile, Rule } from "../src/types.js";

const rules = rulesById();
const ln = (text: string, file = "f.ts", line = 1): AddedLine => ({ file, line, text });

function runLine(id: string, text: string): boolean {
  const rule = rules.get(id)!;
  const out = rule.check?.(ln(text), { path: "f.ts", added: [], addedCount: 0, binary: false });
  return Boolean(out && (Array.isArray(out) ? out.length : true));
}

function runFile(id: string, file: Partial<ParsedFile>): boolean {
  const rule = rules.get(id) as Rule;
  const full: ParsedFile = { path: "f", added: [], addedCount: 0, binary: false, ...file };
  const out = rule.checkFile?.(full);
  return Boolean(out);
}

describe("debug-statement", () => {
  it.each([
    "console.log(x)",
    "  console.debug('hi')",
    "debugger;",
    "binding.pry",
    "breakpoint()",
    "pdb.set_trace()",
    "var_dump($x)",
    "dd($user)",
  ])("flags %s", (t) => expect(runLine("debug-statement", t)).toBe(true));

  it.each(["console.error('real log')", "const debuggerName = 1", "// console.log is fine in a comment? still flagged"])(
    "is precise about %s",
    (t) => {
      // console.error is allowed; identifier containing 'debugger' is not the keyword.
      if (t.startsWith("console.error") || t.includes("debuggerName")) {
        expect(runLine("debug-statement", t)).toBe(false);
      }
    },
  );
});

describe("focused-test", () => {
  it.each(["it.only('x', () => {})", "describe.only('s', ()=>{})", "fit('x')", "fdescribe('s')", "test.only(", "foo.only("])(
    "flags %s",
    (t) => expect(runLine("focused-test", t)).toBe(true),
  );
  it("ignores a normal it()", () => expect(runLine("focused-test", "it('works', () => {})")).toBe(false));
});

describe("skipped-test", () => {
  it.each(["it.skip('later')", "xit('x')", "xdescribe('s')", "@Ignore", "t.Skip(t)"])("flags %s", (t) =>
    expect(runLine("skipped-test", t)).toBe(true),
  );
});

describe("merge-conflict", () => {
  it.each(["<<<<<<< HEAD", ">>>>>>> feature/x", "======="])("flags %s", (t) =>
    expect(runLine("merge-conflict", t)).toBe(true),
  );
  it.each(["======== section ====", "const a = b === c", "// ----- banner -----"])("ignores %s", (t) =>
    expect(runLine("merge-conflict", t)).toBe(false),
  );
});

describe("todo-marker", () => {
  it("flags TODO and FIXME", () => {
    expect(runLine("todo-marker", "// TODO: fix this")).toBe(true);
    expect(runLine("todo-marker", "# FIXME later")).toBe(true);
  });
  it("ignores ordinary text", () => expect(runLine("todo-marker", "const total = 1")).toBe(false));
});

describe("hardcoded-secret", () => {
  it.each([
    "const k = 'AKIAIOSFODNN7EXAMPLE'.replace(/EXAMPLE/,'ABCDQRST')", // contains AKIA + 16
    "aws_key = 'AKIAABCDEFGHIJKLMNOP'",
    "const apiKey = 'sk-abcd1234efgh5678ijkl'",
    'password = "s3cr3tP@ssw0rd!"',
    "token: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'",
  ])("flags %s", (t) => expect(runLine("hardcoded-secret", t)).toBe(true));

  it.each([
    "const apiKey = process.env.API_KEY",
    "password = '<your-password-here>'",
    "token = 'changeme'",
    "secret = 'example'",
  ])("ignores placeholder %s", (t) => expect(runLine("hardcoded-secret", t)).toBe(false));
});

describe("large-addition & env-file (file rules)", () => {
  it("flags binary files", () => expect(runFile("large-addition", { binary: true })).toBe(true));
  it("flags very large additions", () =>
    expect(runFile("large-addition", { addedCount: 600 })).toBe(true));
  it("ignores normal files", () =>
    expect(runFile("large-addition", { addedCount: 30 })).toBe(false));

  it("flags a committed .env", () => expect(runFile("env-file", { path: "config/.env" })).toBe(true));
  it("ignores .env.example", () => expect(runFile("env-file", { path: ".env.example" })).toBe(false));
  it("ignores a normal file", () => expect(runFile("env-file", { path: "src/env.ts" })).toBe(false));
});
