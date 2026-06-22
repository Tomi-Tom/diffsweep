import type { AddedLine, ParsedFile } from "./types.js";

/**
 * Parse a unified git diff (output of `git diff [--cached]`) into a list of
 * files with their added lines and correct new-file line numbers.
 *
 * Pure function: it takes raw diff text, so it can be tested without a repo.
 * Only added lines (`+`) are tracked — that is what we audit, since removed
 * lines can never ship.
 */
export function parseDiff(raw: string): ParsedFile[] {
  const files: ParsedFile[] = [];
  const lines = raw.split("\n");

  let current: ParsedFile | null = null;
  let newLineNo = 0; // running line number in the new file

  const startFile = (path: string): ParsedFile => {
    const f: ParsedFile = { path, added: [], addedCount: 0, binary: false };
    files.push(f);
    return f;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;

    if (line.startsWith("diff --git ")) {
      // New file section. Resolve the path from the "b/" side when possible.
      current = startFile(parseGitHeaderPath(line));
      newLineNo = 0;
      continue;
    }

    if (!current) continue;

    // Prefer the explicit "+++ b/path" header (handles spaces, renames).
    if (line.startsWith("+++ ")) {
      const p = parsePlusPath(line);
      if (p) current.path = p;
      continue;
    }

    if (line.startsWith("Binary files ") || line.startsWith("GIT binary patch")) {
      current.binary = true;
      continue;
    }

    if (line.startsWith("@@")) {
      const start = parseHunkNewStart(line);
      if (start !== null) newLineNo = start;
      continue;
    }

    // Skip the rest of the metadata headers.
    if (
      line.startsWith("index ") ||
      line.startsWith("--- ") ||
      line.startsWith("old mode ") ||
      line.startsWith("new mode ") ||
      line.startsWith("similarity index ") ||
      line.startsWith("rename ") ||
      line.startsWith("copy ") ||
      line.startsWith("new file mode ") ||
      line.startsWith("deleted file mode ")
    ) {
      continue;
    }

    // Body lines inside a hunk.
    if (line.startsWith("+")) {
      current.added.push({ file: current.path, line: newLineNo, text: line.slice(1) });
      current.addedCount++;
      newLineNo++;
    } else if (line.startsWith("-")) {
      // Removed line: does not advance the new-file counter.
    } else if (line.startsWith("\\")) {
      // "\ No newline at end of file" — ignore.
    } else if (line.startsWith(" ")) {
      // Context line.
      newLineNo++;
    }
    // Any other line (blank trailing, etc.) is ignored.
  }

  return files;
}

function parseGitHeaderPath(header: string): string {
  // `diff --git a/foo/bar.ts b/foo/bar.ts`
  const m = header.match(/ b\/(.+)$/);
  if (m && m[1]) return m[1];
  const m2 = header.match(/ a\/(.+?) b\//);
  return m2 && m2[1] ? m2[1] : "unknown";
}

function parsePlusPath(header: string): string | null {
  // `+++ b/path/to/file` or `+++ /dev/null`
  const rest = header.slice(4).trim();
  if (rest === "/dev/null") return null;
  return rest.startsWith("b/") ? rest.slice(2) : rest;
}

function parseHunkNewStart(header: string): number | null {
  // `@@ -1,4 +12,6 @@ optional section heading`
  const m = header.match(/\+(\d+)/);
  return m && m[1] ? parseInt(m[1], 10) : null;
}
