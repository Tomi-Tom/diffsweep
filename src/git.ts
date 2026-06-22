import { execFileSync } from "node:child_process";

export interface GitTarget {
  /** Human label for the report header, e.g. "staged changes". */
  label: string;
  /** Arguments passed to `git diff`. */
  args: string[];
}

/** Build the `git diff` argument list for the requested mode. */
export function resolveTarget(mode: {
  staged?: boolean;
  unstaged?: boolean;
  ref?: string;
}): GitTarget {
  if (mode.ref) {
    // Diff between the given ref and the working tree (what you'd push).
    return { label: `changes vs ${mode.ref}`, args: ["diff", "--no-color", `${mode.ref}...HEAD`] };
  }
  if (mode.unstaged) {
    return { label: "unstaged changes", args: ["diff", "--no-color"] };
  }
  // Default: staged changes (what a pre-commit hook would inspect).
  return { label: "staged changes", args: ["diff", "--no-color", "--cached"] };
}

export class GitError extends Error {}

/**
 * Accept only characters that appear in legitimate git refs (branches, tags,
 * SHAs, `HEAD~2`, `origin/main`…). This blocks a ref from being interpreted as
 * a `git` option (e.g. `--output=…`) — defence in depth on top of arg parsing.
 */
export function isSafeRef(ref: string): boolean {
  return ref.length > 0 && ref.length <= 200 && /^[A-Za-z0-9_./~^@{}-]+$/.test(ref) && !ref.startsWith("-");
}

/** Run `git` and return stdout, raising a friendly error otherwise. */
export function runGitDiff(target: GitTarget, cwd = process.cwd()): string {
  try {
    return execFileSync("git", target.args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (err: unknown) {
    const e = err as { code?: string; stderr?: string | Buffer };
    if (e.code === "ENOENT") throw new GitError("git is not installed or not on PATH.");
    const stderr = e.stderr ? e.stderr.toString().trim() : "";
    if (/not a git repository/i.test(stderr)) {
      throw new GitError("Not a git repository (run diffsweep from inside one).");
    }
    throw new GitError(stderr || "git diff failed.");
  }
}

/** True if `cwd` is inside a git work tree. */
export function isGitRepo(cwd = process.cwd()): boolean {
  try {
    const out = execFileSync("git", ["rev-parse", "--is-inside-work-tree"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return out.trim() === "true";
  } catch {
    return false;
  }
}
