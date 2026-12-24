// oxlint-disable effecttsgo/node-builtin-import -- a plain script that talks to git
// Puts every release of the `upstream` branch on `upstream-renamed`, with our name.
// Usage: node combraton/upstream/record-release.ts
import * as NodeChildProcess from "node:child_process";

import { prepareTree } from "./prepare.ts";

const BRANCH = "refs/heads/upstream-renamed";
// The line in a commit that says which commit of `upstream` it was made from.
const MADE_FROM = "Made-from";

/** What a run did. */
interface Recorded {
  /** The subjects of the releases that got a commit. */
  readonly added: ReadonlyArray<string>;
  /** Rows of SEAMS.md that leave out nothing of the newest release any more. */
  readonly unused: ReadonlyArray<string>;
}

/**
 * Adds a commit for each release that `upstream-renamed` lacks. When
 * the rules changed since the last run, the last release comes once more, so that the next merge
 * compares two trees with the same names.
 */
export function recordReleases(root: string): Recorded {
  const git = (...args: ReadonlyArray<string>) =>
    NodeChildProcess.execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const find = (ref: string) => git("for-each-ref", "--format=%(objectname)", ref);

  const published = find("refs/remotes/origin/upstream-renamed");
  if (!find(BRANCH) && published) git("update-ref", BRANCH, published);
  let tip = find(BRANCH);
  const last = tip && git("log", "-1", `--format=%(trailers:key=${MADE_FROM},valueonly)`, tip);
  const newer = git(
    "rev-list",
    "--reverse",
    "--first-parent",
    "upstream",
    ...(last ? [`^${last}`] : []),
  );

  const added: string[] = [];
  let unused: ReadonlyArray<string> = [];
  for (const release of [last, ...newer.split("\n")].filter(Boolean)) {
    const prepared = prepareTree(root, release);
    const { tree } = prepared;
    unused = prepared.unused;
    if (tip && tree === git("rev-parse", `${tip}^{tree}`)) continue;
    const subject = git("log", "-1", "--format=%s", release);
    const message = `${subject}, with our name\n\n${MADE_FROM}: ${release}`;
    tip = git("commit-tree", tree, ...(tip ? ["-p", tip] : []), "-m", message);
    git("update-ref", BRANCH, tip);
    added.push(subject);
  }
  return { added, unused };
}

if (import.meta.main) {
  const { added, unused } = recordReleases(process.cwd());
  const lines = [
    ...(added.length > 0
      ? added.map((subject) => `Added ${subject}`)
      : ["upstream-renamed is up to date."]),
    ...unused.map((path) => `${path}: names nothing in this release. Remove or correct its row.`),
  ];
  process.stdout.write(`${lines.join("\n")}\n`);
}
