import type { ScanResult } from "../types.js";

/** Machine-readable report for CI consumption. */
export function renderJson(result: ScanResult, label: string): string {
  return JSON.stringify(
    {
      tool: "diffsweep",
      target: label,
      summary: {
        errors: result.errorCount,
        warnings: result.warningCount,
        filesScanned: result.filesScanned,
        addedLines: result.addedLines,
      },
      findings: result.findings,
    },
    null,
    2,
  );
}
