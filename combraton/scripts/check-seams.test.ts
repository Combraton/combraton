// oxlint-disable effecttsgo/node-builtin-import -- deletes a file in a temporary repository
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { checkSeams, findSeamProblems } from "./check-seams.ts";
import { temporaryRepository } from "./testkit.ts";

const table = (...paths: ReadonlyArray<string>) =>
  [
    "# Seams",
    "",
    "| Path | Why | How to redo it after an update |",
    "| ---- | --- | ------------------------------ |",
    ...paths.map((path) => `| \`${path}\` | because | by hand |`),
  ].join("\n");

const changed = (path: string) => ({ path, removed: false });
const removed = (path: string) => ({ path, removed: true });
const files = (problems: ReadonlyArray<string>) => problems.map((text) => text.split(":")[0]);

describe("findSeamProblems", () => {
  it("passes when every file we touched has its row", () => {
    const changes = [changed("package.json"), removed("docs/a.md"), removed(".github/w/ci.yml")];

    expect(findSeamProblems(changes, table("package.json", "docs/a.md", ".github/w/"))).toEqual([]);
  });

  it("never asks for a row for files in our own folders", () => {
    const changes = [
      changed("combraton/runner/a.ts"),
      changed("apps/server/src/combraton/a.ts"),
      changed("apps/web/src/combraton/a.ts"),
    ];

    expect(findSeamProblems(changes, table())).toEqual([]);
  });

  it("reports every file without a row, not only the first", () => {
    const problems = findSeamProblems([changed("package.json"), removed("docs/a.md")], table());

    expect(problems).toEqual([
      "package.json: differs from T3's code but has no row in combraton/docs/SEAMS.md. Add one that says why and how to redo it.",
      "docs/a.md: removed from T3's code but has no row in combraton/docs/SEAMS.md. Add one that says why and how to redo it.",
    ]);
  });

  it("does not let a folder row cover a file that was changed or added", () => {
    const changes = [removed("docs/old.md"), changed("docs/new.md")];

    expect(findSeamProblems(changes, table("docs/"))).toEqual([
      "docs/new.md: differs from T3's code but has no row in combraton/docs/SEAMS.md. Add one that says why and how to redo it. The row for docs/ only covers removed files.",
    ]);
  });

  it("lets a `*` in a row stand for part of one name, for removed files", () => {
    const changes = [
      removed("scripts/mobile-e2e.ts"),
      removed("scripts/mobile-audit/diff.ts"),
      removed("patches/expo-audio@1.patch"),
    ];

    expect(findSeamProblems(changes, table("scripts/mobile-*", "patches/expo-*"))).toEqual([]);
  });

  it("still asks for a row for a removed file that no pattern names", () => {
    const changes = [
      removed("scripts/mobile-e2e.ts"),
      removed("scripts/dev-runner.ts"),
      removed("scripts/lib/mobile-e2e.ts"),
    ];

    expect(files(findSeamProblems(changes, table("scripts/mobile-*")))).toEqual([
      "scripts/dev-runner.ts",
      "scripts/lib/mobile-e2e.ts",
    ]);
  });

  it("does not let a pattern cover a file that was changed or added", () => {
    const changes = [removed("scripts/mobile-old.ts"), changed("scripts/mobile-new.ts")];

    expect(findSeamProblems(changes, table("scripts/mobile-*"))).toEqual([
      "scripts/mobile-new.ts: differs from T3's code but has no row in combraton/docs/SEAMS.md. Add one that says why and how to redo it. The row for scripts/mobile-* only covers removed files.",
    ]);
  });

  it("reports a pattern under which nothing is removed", () => {
    expect(findSeamProblems([changed("scripts/a.ts")], table("scripts/a.ts", "docs/*"))).toEqual([
      "docs/*: has a row in combraton/docs/SEAMS.md but no file under it is removed from T3's code. Remove the row.",
    ]);
  });

  it("reports rows for files and folders that no longer differ", () => {
    const problems = findSeamProblems([], table("package.json", "docs/", "combraton/a.ts"));

    expect(problems).toEqual([
      "package.json: has a row in combraton/docs/SEAMS.md but no longer differs from T3's code. Remove the row.",
      "docs/: has a row in combraton/docs/SEAMS.md but no file under it is removed from T3's code. Remove the row.",
      "combraton/a.ts: has a row in combraton/docs/SEAMS.md but is in one of our own folders. Remove the row.",
    ]);
  });
});

describe("the rows of SEAMS.md", () => {
  const rows = (...lines: ReadonlyArray<string>) => [table(), ...lines].join("\n");

  it("asks for why a file differs and how to redo it", () => {
    const changes = [changed("a.ts"), changed("b.ts"), changed("c.ts")];
    const seams = rows(
      "| `a.ts` |  | by hand |",
      "| `b.ts` | because |   |",
      "| `c.ts` | because |",
    );

    expect(findSeamProblems(changes, seams)).toEqual([
      'a.ts: its row in combraton/docs/SEAMS.md has an empty "Why" cell. Fill it in.',
      'b.ts: its row in combraton/docs/SEAMS.md has an empty "How to redo it" cell. Fill it in.',
      'c.ts: its row in combraton/docs/SEAMS.md has an empty "How to redo it" cell. Fill it in.',
    ]);
  });

  it("reports a path listed twice, once", () => {
    expect(findSeamProblems([changed("a.ts")], table("a.ts", "a.ts", "a.ts"))).toEqual([
      "a.ts: is listed more than once in combraton/docs/SEAMS.md. Keep one row.",
    ]);
  });

  it("does not take a written pipe as the end of a cell", () => {
    const seams = rows("| `a.ts` | adds `x \\| y` |  |");

    expect(findSeamProblems([changed("a.ts")], seams)).toHaveLength(1);
  });
});

/** T3's release on `upstream`, our commit on top of it, and a newer release we have not merged. */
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
  git("switch", "--quiet", "upstream");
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
    git("update-ref", "refs/remotes/origin/upstream", "upstream");
    git("branch", "--quiet", "-D", "upstream");

    expect(files(checkSeams(root))).toEqual(["committed.ts"]);
  });

  it("compares with the newer release when the local upstream branch is behind", () => {
    const { root, git, write, commitAll } = repository("stale-local");
    git("update-ref", "refs/remotes/origin/upstream", "upstream");
    git("branch", "--quiet", "--force", "upstream", "upstream~1");
    // The newer release is merged, and the merge loses it in one file.
    expect(() => git("merge", "--quiet", "origin/upstream")).toThrow();
    write("committed.ts", "ours\n");
    write("edited.ts", "t3\n");
    commitAll("take the newer release");

    expect(files(checkSeams(root))).toEqual(["committed.ts", "edited.ts"]);
  });

  it("says what to do when the two upstream branches have split and both were merged", () => {
    const { root, git, write, commitAll } = repository("split");
    git("switch", "--quiet", "--create", "published", "upstream~1");
    write("published.ts", "another release\n");
    commitAll("another release");
    git("update-ref", "refs/remotes/origin/upstream", "published");
    git("switch", "--quiet", "work");
    git("merge", "--quiet", "--no-edit", "published");
    expect(() => git("merge", "--quiet", "upstream")).toThrow();
    write("committed.ts", "ours\n");
    commitAll("take both");

    expect(() => checkSeams(root)).toThrow("upstream and origin/upstream have split");
  });

  it("says what to do when the checkout shares no history with upstream", () => {
    const { root, git } = repository("no-history");
    git("switch", "--quiet", "--orphan", "elsewhere");
    git("commit", "--quiet", "--allow-empty", "-m", "unrelated");

    expect(() => checkSeams(root)).toThrow("git fetch --unshallow");
  });

  it("says what to do when neither upstream branch exists", () => {
    const { root, git } = repository("no-upstream");
    git("branch", "--quiet", "-D", "upstream");

    expect(() => checkSeams(root)).toThrow("git fetch origin upstream");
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
    mergeKeepingOurs(git, "upstream");

    expect(files(checkSeams(root))).toEqual(["committed.ts"]);
  });

  it("does the same when a branch of ours brings the newer release", () => {
    const { root, git } = repository("open-merge-of-ours");
    git("switch", "--quiet", "--create", "newer-main", "work~1");
    git("merge", "--quiet", "--no-ff", "upstream");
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
    expect(() => git("merge", "--quiet", "upstream")).toThrow();
    write("committed.ts", "ours\n");
    commitAll("take the newer release");
    git("merge", "--quiet", "--no-commit", "older");

    expect(files(checkSeams(root))).toEqual(["committed.ts", "deleted.ts"]);
  });

  it("finds the open merge of a linked worktree", () => {
    const { root, git } = repository("open-merge-worktree");
    const worktree = `${root}-linked`;
    git("switch", "--quiet", "upstream");
    git("worktree", "add", "--quiet", worktree, "work");
    mergeKeepingOurs((...args) => git("-C", worktree, ...args), "upstream");

    expect(files(checkSeams(worktree))).toEqual(["committed.ts"]);
  });
});
