// oxlint-disable effecttsgo/node-builtin-import -- deletes a file in a temporary repository
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { checkSeams, findSeamProblems } from "./check-seams.ts";
import { temporaryRepository } from "./testkit.ts";

const page = (leftOut: ReadonlyArray<string>, changed: ReadonlyArray<string>) =>
  [
    "# Seams",
    "## Left out",
    "| Path | Why |",
    "| ---- | --- |",
    ...leftOut,
    "## Changed",
    "| Path | Why | How to redo it after an update |",
    "| ---- | --- | ------------------------------ |",
    ...changed,
  ].join("\n");

const leaving = (...paths: ReadonlyArray<string>) =>
  paths.map((path) => `| \`${path}\` | because |`);
const table = (...paths: ReadonlyArray<string>) =>
  page(
    [],
    paths.map((path) => `| \`${path}\` | because | by hand |`),
  );

const changed = (path: string) => ({ path, removed: false });
const removed = (path: string) => ({ path, removed: true });
const files = (problems: ReadonlyArray<string>) => problems.map((text) => text.split(":")[0]);

describe("findSeamProblems", () => {
  it("passes when every file we touched has its row", () => {
    const changes = [changed("package.json"), removed("docs/a.md"), removed(".github/w/ci.yml")];
    const seams = page(leaving("docs/a.md", ".github/w/"), ["| `package.json` | why | how |"]);

    expect(findSeamProblems(changes, ["package.json"], seams)).toEqual([]);
  });

  it("never asks for a row for files in our own folders", () => {
    const ours = [
      "combraton/runner/a.ts",
      "apps/server/src/combraton/a.ts",
      "apps/web/src/combraton/a.ts",
    ];

    expect(findSeamProblems(ours.map(changed), ours, table())).toEqual([]);
  });

  it("reports every file without a row, not only the first", () => {
    const changes = [changed("package.json"), removed("docs/a.md")];

    expect(findSeamProblems(changes, [], table())).toEqual([
      'package.json: differs from T3\'s code but has no row in combraton/docs/SEAMS.md. Add one under "Changed" that says why and how to redo it.',
      'docs/a.md: removed from T3\'s code but not named under "Left out" in combraton/docs/SEAMS.md. Add it there.',
    ]);
  });

  it("wants a removed file under Left out, because only that table keeps it away", () => {
    expect(files(findSeamProblems([removed("a.ts")], [], table("a.ts")))).toEqual(["a.ts"]);
  });

  it("reports a file that is here although we say that we leave it out", () => {
    const seams = page(leaving("scripts/mobile-*"), ["| `scripts/mobile-ours.ts` | why | how |"]);
    const here = ["scripts/mobile-e2e.ts", "scripts/mobile-ours.ts", "scripts/dev.ts"];

    expect(findSeamProblems([changed("scripts/mobile-ours.ts")], here, seams)).toEqual([
      'scripts/mobile-e2e.ts: combraton/docs/SEAMS.md leaves out scripts/mobile-*. Remove the file, or give it a row under "Changed".',
    ]);
  });

  it("reports rows for files that no longer differ", () => {
    expect(findSeamProblems([], [], table("package.json", "combraton/a.ts"))).toEqual([
      "package.json: has a row in combraton/docs/SEAMS.md but no longer differs from T3's code. Remove the row.",
      "combraton/a.ts: has a row in combraton/docs/SEAMS.md but is in one of our own folders. Remove the row.",
    ]);
  });
});

describe("the rows of SEAMS.md", () => {
  it("asks for why a file differs and how to redo it", () => {
    const changes = [changed("a.ts"), changed("b.ts"), changed("c.ts"), removed("d.ts")];
    const seams = page(
      ["| `d.ts` |  |"],
      ["| `a.ts` |  | by hand |", "| `b.ts` | because |   |", "| `c.ts` | because |"],
    );

    expect(findSeamProblems(changes, [], seams)).toEqual([
      'a.ts: its row in combraton/docs/SEAMS.md has an empty "Why" cell. Fill it in.',
      'b.ts: its row in combraton/docs/SEAMS.md has an empty "How to redo it" cell. Fill it in.',
      'c.ts: its row in combraton/docs/SEAMS.md has an empty "How to redo it" cell. Fill it in.',
      'd.ts: its row in combraton/docs/SEAMS.md has an empty "Why" cell. Fill it in.',
    ]);
  });

  it("reports a path listed twice, once", () => {
    expect(findSeamProblems([changed("a.ts")], [], table("a.ts", "a.ts", "a.ts"))).toEqual([
      "a.ts: is listed more than once in combraton/docs/SEAMS.md. Keep one row.",
    ]);
  });

  it("does not take a written pipe as the end of a cell", () => {
    const seams = page([], ["| `a.ts` | adds `x \\| y` |  |"]);

    expect(findSeamProblems([changed("a.ts")], [], seams)).toHaveLength(1);
  });
});

/** T3's release on `upstream-renamed`, our commit on top of it, and a newer release we have not merged. */
function repository(name: string) {
  const { root, git, write } = temporaryRepository(name);
  const commitAll = (message: string) => {
    git("add", "-A");
    git("commit", "--quiet", "-m", message);
  };
  for (const path of ["committed.ts", "edited.ts", "deleted.ts"]) write(path, "t3\n");
  write("combraton/docs/SEAMS.md", table());
  commitAll("release");
  git("switch", "--quiet", "--create", "work");
  git("switch", "--quiet", "upstream-renamed");
  for (const path of ["committed.ts", "edited.ts", "newer-release.ts"]) write(path, "newer t3\n");
  commitAll("newer release");
  git("switch", "--quiet", "work");
  write("committed.ts", "ours\n");
  commitAll("ours");
  return { root, git, write, commitAll };
}

describe("checkSeams on a repository", () => {
  it("sees committed, uncommitted and untracked changes since the release we are on", () => {
    const { root, write } = repository("local");
    write("edited.ts", "ours\n");
    NodeFS.rmSync(NodePath.join(root, "deleted.ts"));
    write("untracked.ts", "ours\n");

    expect(files(checkSeams(root))).toEqual([
      "committed.ts",
      "deleted.ts",
      "edited.ts",
      "untracked.ts",
    ]);
  });

  it("uses origin/upstream when there is no local upstream branch", () => {
    const { root, git } = repository("remote-only");
    git("update-ref", "refs/remotes/origin/upstream-renamed", "upstream-renamed");
    git("branch", "--quiet", "-D", "upstream-renamed");

    expect(files(checkSeams(root))).toEqual(["committed.ts"]);
  });

  it("compares with the newer release when the local upstream branch is behind", () => {
    const { root, git, write, commitAll } = repository("stale-local");
    git("update-ref", "refs/remotes/origin/upstream-renamed", "upstream-renamed");
    git("branch", "--quiet", "--force", "upstream-renamed", "upstream-renamed~1");
    // The newer release is merged, and the merge loses it in one file.
    expect(() => git("merge", "--quiet", "origin/upstream-renamed")).toThrow();
    write("committed.ts", "ours\n");
    write("edited.ts", "t3\n");
    commitAll("take the newer release");

    expect(files(checkSeams(root))).toEqual(["committed.ts", "edited.ts"]);
  });

  it("says what to do when the two upstream branches have split and both were merged", () => {
    const { root, git, write, commitAll } = repository("split");
    git("switch", "--quiet", "--create", "published", "upstream-renamed~1");
    write("published.ts", "another release\n");
    commitAll("another release");
    git("update-ref", "refs/remotes/origin/upstream-renamed", "published");
    git("switch", "--quiet", "work");
    git("merge", "--quiet", "--no-edit", "published");
    expect(() => git("merge", "--quiet", "upstream-renamed")).toThrow();
    write("committed.ts", "ours\n");
    commitAll("take both");

    expect(() => checkSeams(root)).toThrow(
      "upstream-renamed and origin/upstream-renamed have split",
    );
  });

  it("says what to do when the checkout shares no history with upstream-renamed", () => {
    const { root, git } = repository("no-history");
    git("switch", "--quiet", "--orphan", "elsewhere");
    git("commit", "--quiet", "--allow-empty", "-m", "unrelated");

    expect(() => checkSeams(root)).toThrow("git fetch --unshallow");
  });

  it("says what to do when neither upstream branch exists", () => {
    const { root, git } = repository("no-upstream");
    git("branch", "--quiet", "-D", "upstream-renamed");

    expect(() => checkSeams(root)).toThrow("git fetch origin upstream-renamed");
  });
});

describe("checkSeams while a merge is open", () => {
  /** Merges `branch`, which clashes with our file, keeps our side and stops before the commit. */
  const mergeKeepingOurs = (git: (...args: string[]) => string, branch: string) => {
    expect(() => git("merge", "--no-commit", branch)).toThrow();
    git("checkout", "--ours", "committed.ts");
    git("add", "-A");
  };

  it("compares with the newer release that is being merged", () => {
    const { root, git } = repository("open-merge");
    mergeKeepingOurs(git, "upstream-renamed");

    expect(files(checkSeams(root))).toEqual(["committed.ts"]);
  });

  it("does the same when a branch of ours brings the newer release", () => {
    const { root, git } = repository("open-merge-of-ours");
    git("switch", "--quiet", "--create", "newer-main", "work~1");
    git("merge", "--quiet", "--no-ff", "upstream-renamed");
    git("switch", "--quiet", "work");
    mergeKeepingOurs(git, "newer-main");

    expect(files(checkSeams(root))).toEqual(["committed.ts"]);
  });

  it("keeps our release when the merged branch is on the same one", () => {
    const { root, git, write, commitAll } = repository("open-merge-same");
    git("switch", "--quiet", "--create", "other", "work~1");
    write("edited.ts", "theirs\n");
    commitAll("theirs");
    git("switch", "--quiet", "work");
    git("merge", "--quiet", "--no-commit", "other");

    expect(files(checkSeams(root))).toEqual(["committed.ts", "edited.ts"]);
  });

  it("keeps our release when the merged branch is on an older one", () => {
    const { root, git, write, commitAll } = repository("open-merge-older");
    git("switch", "--quiet", "--create", "older", "work~1");
    write("deleted.ts", "theirs\n");
    commitAll("theirs");
    git("switch", "--quiet", "work");
    expect(() => git("merge", "--quiet", "upstream-renamed")).toThrow();
    write("committed.ts", "ours\n");
    commitAll("take the newer release");
    git("merge", "--quiet", "--no-commit", "older");

    expect(files(checkSeams(root))).toEqual(["committed.ts", "deleted.ts"]);
  });

  it("finds the open merge of a linked worktree", () => {
    const { root, git } = repository("open-merge-worktree");
    const worktree = `${root}-linked`;
    git("switch", "--quiet", "upstream-renamed");
    git("worktree", "add", "--quiet", worktree, "work");
    mergeKeepingOurs((...args) => git("-C", worktree, ...args), "upstream-renamed");

    expect(files(checkSeams(worktree))).toEqual(["committed.ts"]);
  });
});
