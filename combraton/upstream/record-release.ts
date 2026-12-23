// oxlint-disable effecttsgo/node-builtin-import -- a plain script that talks to git
// Puts every release of the `upstream` branch on `upstream-renamed`, with our name.
// Usage: node combraton/upstream/record-release.ts
import * as NodeChildProcess from "node:child_process";

import { prepareTree } from "./prepare.ts";

const BRANCH = "refs/heads/upstream-renamed";
// The line in a commit that says which commit of `upstream` it was made from.
const MADE_FROM = "Made-from";

/**
 * Adds a commit for each release that `upstream-renamed` lacks and returns their subjects. When
 * the rules changed since the last run, the last release comes once more, so that the next merge
 * compares two trees with the same names.
 */
export function recordReleases(root: string): string[] {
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
  for (const release of [last, ...newer.split("\n")].filter(Boolean)) {
    const tree = prepareTree(root, release);
    if (tip && tree === git("rev-parse", `${tip}^{tree}`)) continue;
    const subject = git("log", "-1", "--format=%s", release);
    const message = `${subject}, with our name\n\n${MADE_FROM}: ${release}`;
    tip = git("commit-tree", tree, ...(tip ? ["-p", tip] : []), "-m", message);
    git("update-ref", BRANCH, tip);
    added.push(subject);
  }
  return added;
}

if (import.meta.main) {
  const added = recordReleases(process.cwd());
  const lines = added.map((subject) => `Added ${subject}`);
  process.stdout.write(`${lines.join("\n") || "upstream-renamed is up to date."}\n`);
}
