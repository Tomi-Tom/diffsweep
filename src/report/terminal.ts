import type { Finding, ScanResult } from "../types.js";
import { color as c } from "./color.js";

function groupByFile(findings: Finding[]): Map<string, Finding[]> {
  const map = new Map<string, Finding[]>();
  for (const f of findings) {
    const arr = map.get(f.file) ?? [];
    arr.push(f);
    map.set(f.file, arr);
  }
  return map;
}

/** Render a scan result for the terminal. Returns the string to print. */
export function renderTerminal(result: ScanResult, label: string): string {
  const lines: string[] = [];
  const { findings } = result;

  lines.push("");
  lines.push(c.bold(`  diffsweep`) + c.gray(`  ·  ${label}`));
  lines.push("");

  if (findings.length === 0) {
    lines.push(
      "  " +
        c.green("✓ clean") +
        c.gray(`  — scanned ${result.filesScanned} file(s), ${result.addedLines} added line(s)`),
    );
    lines.push("");
    return lines.join("\n");
  }

  for (const [file, group] of groupByFile(findings)) {
    lines.push("  " + c.cyan(c.bold(file)));
    for (const f of group) {
      const badge =
        f.severity === "error" ? c.red("error  ") : c.yellow("warning");
      const locRaw = f.line > 0 ? `:${f.line}` : "";
      lines.push(`    ${badge} ${c.gray(locRaw.padEnd(6))} ${f.message}  ${c.gray(`(${f.rule})`)}`);
      if (f.snippet) lines.push(`            ${c.dim(f.snippet)}`);
    }
    lines.push("");
  }

  const e = result.errorCount;
  const w = result.warningCount;
  const parts: string[] = [];
  if (e > 0) parts.push(c.red(`${e} error${e === 1 ? "" : "s"}`));
  if (w > 0) parts.push(c.yellow(`${w} warning${w === 1 ? "" : "s"}`));
  lines.push("  " + c.bold(parts.join(c.gray(", "))));
  lines.push("");
  lines.push(
    "  " + c.gray("Suppress a line: append ") + c.dim("diffsweep-ignore") + c.gray(" to it."),
  );
  lines.push(
    "  " + c.gray("Report without failing: ") + c.dim("diffsweep --no-fail") + c.gray("."),
  );
  lines.push("");
  return lines.join("\n");
}
