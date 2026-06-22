import type { AddedLine, ParsedFile, Rule, RuleHit } from "../types.js";

const hit = (line: AddedLine, message: string): RuleHit => ({
  file: line.file,
  line: line.line,
  message,
  snippet: line.text.trim().slice(0, 200),
});

/**
 * Debug leftovers. Kept to unambiguous markers so the signal stays high —
 * `print(`/`System.out` style lines are intentionally excluded (too often legit).
 */
const debugStatement: Rule = {
  id: "debug-statement",
  severity: "error",
  description: "Leftover debug statement (console.log, debugger, breakpoint, pry…)",
  check(line) {
    const t = line.text;
    const patterns: RegExp[] = [
      /\bconsole\.(log|debug|trace|dir|table)\s*\(/,
      /\bdebugger\b\s*;?/,
      /\bbinding\.pry\b/,
      /\bbyebug\b/,
      /\bbreakpoint\s*\(\s*\)/,
      /\b(?:i?pdb)\.set_trace\s*\(/,
      /\bvar_dump\s*\(/,
      /\bdd\s*\(/,
    ];
    return patterns.some((re) => re.test(t)) ? hit(line, "Leftover debug statement") : null;
  },
};

/** Focused tests silently disable the rest of the suite while CI stays green. */
const focusedTest: Rule = {
  id: "focused-test",
  severity: "error",
  description: "Focused test (.only / fdescribe / fit) — disables the rest of the suite",
  check(line) {
    const t = line.text;
    const re =
      /(?:\b(?:describe|context|it|test|suite|bench|expect)\.only\b|\.only\s*\(|\bf(?:describe|it|context|test)\s*\()/;
    return re.test(t) ? hit(line, "Focused test will skip every other test") : null;
  },
};

/** Skipped tests are usually meant to be temporary. */
const skippedTest: Rule = {
  id: "skipped-test",
  severity: "warning",
  description: "Skipped/disabled test (.skip, xit, xdescribe, @Ignore)",
  check(line) {
    const t = line.text;
    const re =
      /(?:\b(?:describe|context|it|test|suite)\.skip\b|\.skip\s*\(|\bx(?:describe|it|context|test)\s*\(|@Ignore\b|@pytest\.mark\.skip|\bt\.Skip\s*\()/;
    return re.test(t) ? hit(line, "Disabled test") : null;
  },
};

/** Unresolved merge conflict markers. */
const mergeConflict: Rule = {
  id: "merge-conflict",
  severity: "error",
  description: "Unresolved merge conflict marker",
  check(line) {
    const t = line.text;
    if (/^(<{7}|>{7})(\s|$)/.test(t) || /^={7}$/.test(t)) {
      return hit(line, "Unresolved merge conflict marker");
    }
    return null;
  },
};

/** Newly added TODO/FIXME-style markers. */
const todoMarker: Rule = {
  id: "todo-marker",
  severity: "warning",
  description: "Newly added TODO / FIXME / HACK / XXX marker",
  check(line) {
    const m = line.text.match(/\b(TODO|FIXME|HACK|XXX|WIP)\b/);
    return m ? hit(line, `Added a ${m[1]} marker`) : null;
  },
};

const SECRET_PLACEHOLDERS =
  /(process\.env|import\.meta|os\.environ|getenv|<[^>]+>|\byour[_-]|example|changeme|placeholder|dummy|xxxx|todo|\.\.\.)/i;

/** Hardcoded secrets / credentials. */
const hardcodedSecret: Rule = {
  id: "hardcoded-secret",
  severity: "error",
  description: "Possible hardcoded secret (API key, token, private key, password)",
  check(line) {
    const t = line.text;
    const signatures: Array<[RegExp, string]> = [
      [/\bAKIA[0-9A-Z]{16}\b/, "AWS access key id"],
      [/-----BEGIN (?:RSA |EC |OPENSSH |PGP |DSA )?PRIVATE KEY-----/, "private key"],
      [/\bghp_[0-9A-Za-z]{36}\b/, "GitHub token"],
      [/\bgithub_pat_[0-9A-Za-z_]{22,}\b/, "GitHub fine-grained token"],
      [/\bxox[baprs]-[0-9A-Za-z-]{10,}\b/, "Slack token"],
      [/\bsk-(?:proj-)?[0-9A-Za-z_-]{32,}\b/, "API secret key"],
    ];
    for (const [re, what] of signatures) {
      if (re.test(t)) return hit(line, `Possible hardcoded ${what}`);
    }
    // Generic assignment: key = "long literal value", excluding env lookups/placeholders.
    const assign = t.match(
      /\b(api[_-]?key|secret|token|password|passwd|client[_-]?secret|access[_-]?token|auth[_-]?token)\b\s*[:=]\s*['"]([^'"]{8,})['"]/i,
    );
    if (assign && assign[2] && !SECRET_PLACEHOLDERS.test(assign[2])) {
      return hit(line, `Possible hardcoded ${assign[1]!.toLowerCase()}`);
    }
    return null;
  },
};

/** Whole-file checks: oversized additions, binaries, and committed .env files. */
const LARGE_FILE_THRESHOLD = 500;

const largeAddition: Rule = {
  id: "large-addition",
  severity: "warning",
  description: `Very large added block (> ${LARGE_FILE_THRESHOLD} lines) or binary file`,
  checkFile(file) {
    if (file.binary) {
      return { file: file.path, line: 0, message: "Binary file added", snippet: file.path };
    }
    if (file.addedCount > LARGE_FILE_THRESHOLD) {
      return {
        file: file.path,
        line: 0,
        message: `${file.addedCount} lines added — is this generated or vendored?`,
        snippet: file.path,
      };
    }
    return null;
  },
};

const envFile: Rule = {
  id: "env-file",
  severity: "warning",
  description: "A real .env file is being committed (secrets may leak)",
  checkFile(file) {
    const base = file.path.split("/").pop() ?? file.path;
    const isEnv = /^\.env(\.[A-Za-z0-9]+)?$/.test(base);
    const isTemplate = /\.(example|sample|template|dist|local\.example)$/i.test(base) ||
      base === ".env.example";
    if (isEnv && !isTemplate) {
      return { file: file.path, line: 0, message: "Committing a .env file", snippet: file.path };
    }
    return null;
  },
};

export const allRules: Rule[] = [
  debugStatement,
  focusedTest,
  skippedTest,
  mergeConflict,
  todoMarker,
  hardcodedSecret,
  largeAddition,
  envFile,
];

export const ruleIds = allRules.map((r) => r.id);

export function rulesById(): Map<string, Rule> {
  return new Map(allRules.map((r) => [r.id, r]));
}
