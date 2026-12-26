// oxlint-disable effecttsgo/node-builtin-import -- small scripts that ask git and read files with Node's own modules
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

/** The repository these scripts sit in. */
export const repositoryRoot = NodePath.resolve(import.meta.dirname, "../..");

/** The folder in T3's server where T3's code meets ours. */
export const serverGlue = "apps/server/src/combraton";

/** The folder in T3's web app where T3's code meets ours. */
export const webGlue = "apps/web/src/combraton";

/** Both of those folders, each ending in `/` so that they match only what lies inside. */
export const glueFolders = [`${serverGlue}/`, `${webGlue}/`];

/** True for our own code. Everything else in the repository is T3 Code. */
export const isOurs = (path: string) =>
  ["combraton/", ...glueFolders].some((folder) => path.startsWith(folder));

// A developer's own settings may ask for colours, which would turn file names into something else.
const plain = ["-c", "color.ui=false", "-c", "color.grep=false"];

/** Runs git and returns what it printed. Throws git's own message when it fails. */
export const git = (root: string, ...args: ReadonlyArray<string>) =>
  NodeChildProcess.execFileSync("git", [...plain, ...args], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });

/** The fields of a git command run with `-z`, which keeps unusual file names intact. */
export const gitFields = (root: string, ...args: ReadonlyArray<string>) =>
  git(root, ...args)
    .split("\0")
    .filter(Boolean);

/** The files under `paths` that git has or would add, so checks also work before a commit. */
export const listFiles = (root: string, ...paths: ReadonlyArray<string>) =>
  gitFields(
    root,
    "ls-files",
    "-z",
    "--cached",
    "--others",
    "--exclude-standard",
    "--",
    ...paths,
  ).filter((path) => NodeFS.existsSync(NodePath.join(root, path)));

/** The text of a file, named from the repository root. */
export const readText = (root: string, path: string) =>
  NodeFS.readFileSync(NodePath.join(root, path), "utf8");

/** One rule about the code, and how to find the places that break it. */
export interface Check {
  readonly name: string;
  readonly rule: string;
  readonly find: (root: string) => ReadonlyArray<string>;
}

// A check that cannot run is a problem too, and must not stop the other checks.
function problemsOf(check: Check): ReadonlyArray<string> {
  try {
    return check.find(repositoryRoot);
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
}

/** Runs the checks, prints every problem and makes the process fail when there is one. */
export function runChecks(checks: ReadonlyArray<Check>): void {
  for (const check of checks) {
    const problems = problemsOf(check);
    const verdict = problems.length === 0 ? "ok  " : "FAIL";
    process.stdout.write(`${verdict} ${check.name}: ${check.rule}\n`);
    for (const problem of problems) process.stdout.write(`     - ${problem}\n`);
    if (problems.length > 0) process.exitCode = 1;
  }
}
