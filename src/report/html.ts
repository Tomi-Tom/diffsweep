import type { Finding, ScanResult } from "../types.js";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Build a self-contained, shareable HTML report (no external assets). */
export function renderHtml(result: ScanResult, label: string): string {
  const { findings, errorCount, warningCount } = result;
  const byFile = new Map<string, Finding[]>();
  for (const f of findings) {
    const a = byFile.get(f.file) ?? [];
    a.push(f);
    byFile.set(f.file, a);
  }

  const fileSections = [...byFile.entries()]
    .map(([file, group]) => {
      const rows = group
        .map((f) => {
          const loc = f.line > 0 ? `line ${f.line}` : "";
          return `<li class="f ${f.severity}">
        <span class="badge ${f.severity}">${f.severity}</span>
        <span class="msg">${esc(f.message)}</span>
        <span class="loc">${esc(loc)}</span>
        <span class="rule">${esc(f.rule)}</span>
        ${f.snippet ? `<pre class="snip">${esc(f.snippet)}</pre>` : ""}
      </li>`;
        })
        .join("\n");
      return `<section class="file"><h2>${esc(file)} <span class="count">${group.length}</span></h2><ul>${rows}</ul></section>`;
    })
    .join("\n");

  const clean = findings.length === 0;
  const summary = clean
    ? `<span class="ok">✓ clean</span>`
    : `${errorCount > 0 ? `<span class="pill err">${errorCount} error${errorCount === 1 ? "" : "s"}</span>` : ""}
       ${warningCount > 0 ? `<span class="pill warn">${warningCount} warning${warningCount === 1 ? "" : "s"}</span>` : ""}`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>diffsweep report</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
         background: #0d1117; color: #e6edf3; }
  header { padding: 28px 32px; border-bottom: 1px solid #21262d;
           background: linear-gradient(180deg, #161b22, #0d1117); }
  header h1 { margin: 0; font-size: 22px; letter-spacing: -0.5px; }
  header h1 .b { color: #58a6ff; }
  header .sub { color: #8b949e; margin-top: 6px; font-size: 13px; }
  .summary { margin-top: 16px; display: flex; gap: 10px; align-items: center; }
  .pill { padding: 4px 12px; border-radius: 999px; font-weight: 600; font-size: 12px; }
  .pill.err { background: #3d1418; color: #ff7b72; border: 1px solid #f8514933; }
  .pill.warn { background: #3a2e12; color: #e3b341; border: 1px solid #d2992233; }
  .ok { color: #3fb950; font-weight: 700; font-size: 18px; }
  main { padding: 16px 32px 48px; max-width: 980px; }
  .file { margin: 22px 0; }
  .file h2 { font-size: 14px; color: #58a6ff; border-bottom: 1px solid #21262d;
             padding-bottom: 8px; display: flex; align-items: center; gap: 8px; }
  .file h2 .count { background: #21262d; color: #8b949e; border-radius: 999px;
                    padding: 1px 9px; font-size: 11px; }
  ul { list-style: none; margin: 0; padding: 0; }
  li.f { display: grid; grid-template-columns: auto 1fr auto; gap: 8px 12px;
         align-items: baseline; padding: 12px 0; border-bottom: 1px solid #161b22; }
  .badge { font-size: 11px; font-weight: 700; text-transform: uppercase; padding: 2px 8px;
           border-radius: 6px; }
  .badge.error { background: #3d1418; color: #ff7b72; }
  .badge.warning { background: #3a2e12; color: #e3b341; }
  .msg { color: #e6edf3; }
  .loc { color: #8b949e; font-size: 12px; }
  .rule { grid-column: 2; color: #6e7681; font-size: 11px; }
  .snip { grid-column: 1 / -1; margin: 8px 0 0; padding: 10px 12px; background: #161b22;
          border: 1px solid #21262d; border-radius: 8px; color: #c9d1d9; overflow-x: auto;
          white-space: pre-wrap; word-break: break-word; }
  footer { padding: 20px 32px; color: #6e7681; font-size: 12px; border-top: 1px solid #21262d; }
  footer a { color: #58a6ff; text-decoration: none; }
</style>
</head>
<body>
<header>
  <h1><span class="b">diffsweep</span> report</h1>
  <div class="sub">${esc(label)} · ${result.filesScanned} file(s) · ${result.addedLines} added line(s)</div>
  <div class="summary">${summary}</div>
</header>
<main>
  ${clean ? `<p style="color:#3fb950;margin-top:24px">Nothing to sweep — your diff is clean. ✨</p>` : fileSections}
</main>
<footer>Generated locally by <a href="https://www.npmjs.com/package/diffsweep">diffsweep</a> — your code never left this machine.</footer>
</body>
</html>`;
}
