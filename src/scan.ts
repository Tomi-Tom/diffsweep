import { allRules } from "./rules/index.js";
import type { Finding, ParsedFile, Rule, RuleHit, ScanResult } from "./types.js";

export interface ScanOptions {
  /** Restrict to these rule ids. */
  only?: string[];
  /** Exclude these rule ids. */
  skip?: string[];
  /** Rule set to use (defaults to all built-in rules). */
  rules?: Rule[];
  /** Skip line-level rules on generated/vendored files (default: true). */
  defaultIgnore?: boolean;
}

/** Inline suppression: a line carrying this token is skipped by every rule. */
const IGNORE_TOKEN = "diffsweep-ignore";

/**
 * Generated / vendored files where per-line rules only produce noise
 * (a committed minified bundle is full of "secrets" and "console.log").
 * File-level rules (large-addition, env-file) still run on them.
 */
const GENERATED_SEGMENTS = ["/dist/", "/build/", "/vendor/", "/node_modules/", "/.next/", "/coverage/"];
const GENERATED_SUFFIXES = [
  ".min.js",
  ".min.css",
  ".map",
  ".lock",
  ".snap",
  "-lock.json",
  "-lock.yaml",
];
const GENERATED_BASENAMES = ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "composer.lock", "Cargo.lock", "poetry.lock"];

export function isGeneratedPath(path: string): boolean {
  const p = "/" + path;
  const base = path.split("/").pop() ?? path;
  return (
    GENERATED_SEGMENTS.some((seg) => p.includes(seg)) ||
    GENERATED_SUFFIXES.some((suf) => path.endsWith(suf)) ||
    GENERATED_BASENAMES.includes(base)
  );
}

function selectRules(opts: ScanOptions): Rule[] {
  let rules = opts.rules ?? allRules;
  if (opts.only && opts.only.length > 0) {
    const set = new Set(opts.only);
    rules = rules.filter((r) => set.has(r.id));
  }
  if (opts.skip && opts.skip.length > 0) {
    const set = new Set(opts.skip);
    rules = rules.filter((r) => !set.has(r.id));
  }
  return rules;
}

function toFindings(rule: Rule, out: RuleHit | RuleHit[] | null | undefined): Finding[] {
  if (!out) return [];
  const hits = Array.isArray(out) ? out : [out];
  return hits.map((h) => ({ rule: rule.id, severity: rule.severity, ...h }));
}

/**
 * Run the selected rules over parsed diff files. Pure: no IO, fully testable.
 */
export function scan(files: ParsedFile[], opts: ScanOptions = {}): ScanResult {
  const rules = selectRules(opts);
  const useDefaultIgnore = opts.defaultIgnore !== false;
  const findings: Finding[] = [];
  let addedLines = 0;

  for (const file of files) {
    addedLines += file.addedCount;

    for (const rule of rules) {
      if (rule.checkFile) findings.push(...toFindings(rule, rule.checkFile(file)));
    }

    // Per-line rules are skipped on binaries and on generated/vendored files,
    // where they would only generate noise. File-level rules above still ran.
    if (file.binary) continue;
    if (useDefaultIgnore && isGeneratedPath(file.path)) continue;

    for (const line of file.added) {
      if (line.text.includes(IGNORE_TOKEN)) continue;
      for (const rule of rules) {
        if (rule.check) findings.push(...toFindings(rule, rule.check(line, file)));
      }
    }
  }

  // Stable ordering: by file, then line, then rule.
  findings.sort(
    (a, b) =>
      a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule),
  );

  const errorCount = findings.filter((f) => f.severity === "error").length;
  const warningCount = findings.length - errorCount;

  return {
    findings,
    errorCount,
    warningCount,
    filesScanned: files.length,
    addedLines,
  };
}
