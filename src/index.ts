export { parseDiff } from "./diff.js";
export { scan, isGeneratedPath } from "./scan.js";
export type { ScanOptions } from "./scan.js";
export { allRules, ruleIds, rulesById } from "./rules/index.js";
export { renderTerminal } from "./report/terminal.js";
export { renderHtml } from "./report/html.js";
export { renderJson } from "./report/json.js";
export type {
  AddedLine,
  Finding,
  ParsedFile,
  Rule,
  RuleHit,
  ScanResult,
  Severity,
} from "./types.js";
