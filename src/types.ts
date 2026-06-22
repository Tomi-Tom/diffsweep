export type Severity = "error" | "warning";

/** A single line that was added in the diff. */
export interface AddedLine {
  /** File path the line belongs to (new path for renames). */
  file: string;
  /** 1-based line number in the new version of the file. */
  line: number;
  /** The added line content, without the leading "+". */
  text: string;
}

/** A file touched by the diff, with the lines it added. */
export interface ParsedFile {
  path: string;
  added: AddedLine[];
  /** Number of added lines (cheap accessor; equals added.length for text files). */
  addedCount: number;
  /** True when git reported the file as binary. */
  binary: boolean;
}

/** A problem found in the diff. */
export interface Finding {
  /** Rule id, e.g. "debug-statement". */
  rule: string;
  severity: Severity;
  file: string;
  line: number;
  message: string;
  /** The offending line, trimmed for display. */
  snippet: string;
}

/**
 * A check applied to the diff. A rule may inspect lines one at a time
 * (`check`) and/or the whole file at once (`checkFile`). Both are pure.
 */
export interface Rule {
  id: string;
  severity: Severity;
  /** Short human description, shown in `--list`. */
  description: string;
  /** Per-line check. Return a partial finding (or many) or nothing. */
  check?: (line: AddedLine, file: ParsedFile) => RuleHit | RuleHit[] | null | undefined;
  /** Per-file check, for whole-file conditions (size, type…). */
  checkFile?: (file: ParsedFile) => RuleHit | RuleHit[] | null | undefined;
}

/** What a rule returns; the engine fills in rule id + severity. */
export interface RuleHit {
  file: string;
  line: number;
  message: string;
  snippet: string;
}

export interface ScanResult {
  findings: Finding[];
  errorCount: number;
  warningCount: number;
  filesScanned: number;
  addedLines: number;
}
