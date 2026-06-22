import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../src/cli.js";

/**
 * Regression for the gating bug: passing a Pro-gated flag (--config) used to
 * short-circuit with exit 0, handing CI a false clean pass that masked real
 * findings. The fix must keep running the default audit and exit non-zero when
 * the diff has findings.
 */
describe("cli --config gating does not mask findings", () => {
  let dir: string;
  let cwd: string;

  beforeAll(() => {
    cwd = process.cwd();
    dir = mkdtempSync(join(tmpdir(), "diffsweep-cli-"));
    const git = (args: string[]) => execFileSync("git", args, { cwd: dir });
    git(["init", "-q"]);
    git(["config", "user.email", "t@t.test"]);
    git(["config", "user.name", "t"]);
    // A staged change containing an error-severity finding (debug statement).
    writeFileSync(join(dir, "a.ts"), "console.log('leftover');\n");
    git(["add", "a.ts"]);
    process.chdir(dir);
  });

  afterAll(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });

  it("exits non-zero (does not return a misleading 0) when --config is passed and there are findings", () => {
    const log = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const errLog = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    try {
      const code = main(["--config", "rules.json"]);
      expect(code).toBe(1);
    } finally {
      log.mockRestore();
      errLog.mockRestore();
    }
  });

  it("warns about the gated flag on stderr (never on stdout, to keep --json clean)", () => {
    const errLog = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const outLog = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    try {
      main(["--config", "rules.json", "--json"]);
      const errText = errLog.mock.calls.map((c) => String(c[0])).join("");
      const outText = outLog.mock.calls.map((c) => String(c[0])).join("");
      expect(errText).toMatch(/Pro feature/i);
      expect(outText).not.toMatch(/Pro feature/i);
    } finally {
      errLog.mockRestore();
      outLog.mockRestore();
    }
  });
});
