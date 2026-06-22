import { parseArgs } from "node:util";
import { execFileSync } from "node:child_process";
import { writeFileSync, chmodSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseDiff } from "./diff.js";
import { scan } from "./scan.js";
import { resolveTarget, runGitDiff, isGitRepo, isSafeRef, GitError } from "./git.js";
import { renderTerminal } from "./report/terminal.js";
import { renderHtml } from "./report/html.js";
import { renderJson } from "./report/json.js";
import { allRules } from "./rules/index.js";
import { color as c } from "./report/color.js";

const VERSION = "0.1.1";

/** Flags that are presented but not yet unlocked in the free tier. */
const GATED_FLAGS: Record<string, string> = {
  config: "Custom rule packs (--config)",
};

/**
 * A gated flag must never silently swallow the audit. We warn (to stderr so it
 * can't pollute --json on stdout) and let the default audit run, so real
 * findings are still surfaced and the exit code stays meaningful for CI.
 */
function warnGated(values: Record<string, unknown>): void {
  for (const [flag, label] of Object.entries(GATED_FLAGS)) {
    if (values[flag] === undefined) continue;
    process.stderr.write(
      "\n  " +
        c.yellow(`${label} is a diffsweep Pro feature — ignoring it for this run.`) +
        "\n  " +
        c.gray("The free tier ships every built-in rule. Learn more: https://diffsweep.dev/pro") +
        "\n\n",
    );
  }
}

const HELP = `
${c.bold("diffsweep")} — sweep your staged changes for leftovers before you push.

${c.bold("Usage")}
  diffsweep [ref] [options]

${c.bold("What it scans")} (default: staged changes)
  diffsweep                 # staged changes  (git diff --cached)
  diffsweep --unstaged      # working tree     (git diff)
  diffsweep main            # everything on this branch vs main

${c.bold("Output")}
  --html                    write a self-contained HTML report
  --out <file>              HTML path (default: diffsweep-report.html)
  --json                    print machine-readable JSON
  --quiet                   only print on findings

${c.bold("Rules")}
  --only <ids>              run only these rules (comma-separated)
  --skip <ids>              skip these rules (comma-separated)
  --no-default-ignore       also scan generated/vendored files (dist, lockfiles…)
  --list                    list all rules and exit

${c.bold("Exit behaviour")} (for hooks / CI)
  --max-warnings <n>        fail if warnings exceed n (default: Infinity)
  --no-fail                 always exit 0 (report only)
  --install-hook [type]     install a git hook (pre-push | pre-commit)
  --force                   overwrite an existing hook when installing

  --config <file>           ${c.gray("custom rule packs · Pro (ignored on free tier; the audit still runs)")}
  --version, --help

Add ${c.gray("diffsweep-ignore")} to any line to suppress its findings.
Everything runs locally; your code never leaves the machine.
`;

interface Cli {
  values: Record<string, unknown>;
  positionals: string[];
}

function parse(argv: string[]): Cli {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      unstaged: { type: "boolean", default: false },
      html: { type: "boolean", default: false },
      out: { type: "string" },
      json: { type: "boolean", default: false },
      quiet: { type: "boolean", default: false },
      only: { type: "string" },
      skip: { type: "string" },
      list: { type: "boolean", default: false },
      "no-default-ignore": { type: "boolean", default: false },
      "max-warnings": { type: "string" },
      "no-fail": { type: "boolean", default: false },
      "install-hook": { type: "string" },
      force: { type: "boolean", default: false },
      config: { type: "string" },
      version: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  return { values, positionals };
}

function csv(v: unknown): string[] | undefined {
  if (typeof v !== "string" || v.trim() === "") return undefined;
  return v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function installHook(type: string, force: boolean): void {
  const kind = type === "pre-commit" ? "pre-commit" : "pre-push";
  let hooksDir: string;
  try {
    hooksDir = execFileSync("git", ["rev-parse", "--git-path", "hooks"], {
      encoding: "utf8",
    }).trim();
  } catch {
    throw new GitError("Could not locate the git hooks directory.");
  }
  const hookPath = resolve(hooksDir, kind);
  if (existsSync(hookPath) && !force) {
    throw new GitError(`A ${kind} hook already exists at ${hookPath}. Re-run with --force to overwrite.`);
  }
  const script = `#!/bin/sh
# Installed by diffsweep — blocks ${kind} when the diff has leftovers.
npx diffsweep ${kind === "pre-commit" ? "" : "--unstaged"} || exit 1
`;
  mkdirSync(hooksDir, { recursive: true });
  writeFileSync(hookPath, script, { mode: 0o755 });
  chmodSync(hookPath, 0o755);
  process.stdout.write(c.green(`✓ installed ${kind} hook`) + c.gray(` → ${hookPath}\n`));
}

export function main(argv = process.argv.slice(2)): number {
  let cli: Cli;
  try {
    cli = parse(argv);
  } catch (err) {
    process.stderr.write(c.red("error: ") + (err as Error).message + "\n");
    return 2;
  }
  const { values, positionals } = cli;

  if (values.help) {
    process.stdout.write(HELP + "\n");
    return 0;
  }
  if (values.version) {
    process.stdout.write(`diffsweep ${VERSION}\n`);
    return 0;
  }
  if (values.list) {
    process.stdout.write("\n" + c.bold("  Available rules\n\n"));
    for (const r of allRules) {
      const sev = r.severity === "error" ? c.red("error  ") : c.yellow("warning");
      process.stdout.write(`  ${sev}  ${c.cyan(r.id.padEnd(18))} ${c.gray(r.description)}\n`);
    }
    process.stdout.write("\n");
    return 0;
  }

  // A Pro-gated flag must never short-circuit the audit: doing so would hand CI
  // a false clean pass (exit 0) and hide real findings. Warn and keep going.
  warnGated(values);

  if (values["install-hook"] !== undefined) {
    try {
      installHook(String(values["install-hook"] || "pre-push"), Boolean(values.force));
      return 0;
    } catch (err) {
      process.stderr.write(c.red("error: ") + (err as Error).message + "\n");
      return 2;
    }
  }

  if (!isGitRepo()) {
    process.stderr.write(c.red("error: ") + "Not a git repository.\n");
    return 2;
  }

  const ref = positionals[0];
  if (ref !== undefined && !isSafeRef(ref)) {
    process.stderr.write(c.red("error: ") + `Invalid git ref: ${ref}\n`);
    return 2;
  }

  const maxWarnings = values["max-warnings"] !== undefined
    ? Number(values["max-warnings"])
    : Infinity;
  if (Number.isNaN(maxWarnings) || maxWarnings < 0) {
    process.stderr.write(c.red("error: ") + "--max-warnings must be a non-negative number.\n");
    return 2;
  }

  const target = resolveTarget({
    unstaged: Boolean(values.unstaged),
    ref,
  });

  let raw: string;
  try {
    raw = runGitDiff(target);
  } catch (err) {
    process.stderr.write(c.red("error: ") + (err as Error).message + "\n");
    return 2;
  }

  const files = parseDiff(raw);
  if (files.length === 0 && !values.json) {
    if (!values.quiet) {
      process.stdout.write("\n  " + c.gray(`No changes found in ${target.label}.`) + "\n\n");
    }
    return 0;
  }

  const result = scan(files, {
    only: csv(values.only),
    skip: csv(values.skip),
    defaultIgnore: !values["no-default-ignore"],
  });

  if (values.json) {
    process.stdout.write(renderJson(result, target.label) + "\n");
  } else if (!values.quiet || result.findings.length > 0) {
    process.stdout.write(renderTerminal(result, target.label));
  }

  if (values.html) {
    const out = resolve(String(values.out || "diffsweep-report.html"));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, renderHtml(result, target.label), "utf8");
    if (!values.json) {
      process.stdout.write("  " + c.gray(`HTML report → ${out}`) + "\n\n");
    }
  }

  if (values["no-fail"]) return 0;

  if (result.errorCount > 0) return 1;
  if (result.warningCount > maxWarnings) return 1;
  return 0;
}

// Run only when invoked as the CLI entry point, so the module stays importable
// (and side-effect-free) from tests.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main());
}
