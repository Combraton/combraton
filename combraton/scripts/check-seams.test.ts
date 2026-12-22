// oxlint-disable effecttsgo/node-builtin-import -- builds a small git repository on disk for the check to read
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterAll, describe, expect, it } from "vite-plus/test";

import { checkSeams, findSeamProblems } from "./check-seams.ts";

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

  it("reports rows for files and folders that no longer differ", () => {
    const problems = findSeamProblems([], table("package.json", "docs/", "combraton/a.ts"));

    expect(problems).toEqual([
      "package.json: has a row in combraton/docs/SEAMS.md but no longer differs from T3's code. Remove the row.",
      "docs/: has a row in combraton/docs/SEAMS.md but no file under it is removed from T3's code. Remove the row.",
      "combraton/a.ts: has a row in combraton/docs/SEAMS.md but is in one of our own folders. Remove the row.",
    ]);
  });
});

describe("checkSeams on a repository", () => {
  const temporary = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "check-seams-"));
  afterAll(() => NodeFS.rmSync(temporary, { recursive: true, force: true }));

  const git = (root: string, ...args: ReadonlyArray<string>) =>
    NodeChildProcess.execFileSync(
      "git",
      ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args],
      { cwd: root, encoding: "utf8" },
    );
  const write = (root: string, path: string, content: string) => {
    NodeFS.mkdirSync(NodePath.dirname(NodePath.join(root, path)), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(root, path), content);
  };

  /** T3's release on `upstream`, our commit on top of it, and a newer release we have not merged. */
  const repository = (name: string) => {
    const root = NodePath.join(temporary, name);
    NodeFS.mkdirSync(root);
    git(root, "init", "--quiet", "--initial-branch=upstream");
    for (const path of ["committed.ts", "edited.ts", "deleted.ts"]) write(root, path, "t3\n");
    write(root, "combraton/docs/SEAMS.md", table());
    git(root, "add", "-A");
    git(root, "commit", "--quiet", "-m", "release");
    git(root, "switch", "--quiet", "--create", "work");
    git(root, "switch", "--quiet", "upstream");
    write(root, "newer-release.ts", "t3\n");
    git(root, "add", "-A");
    git(root, "commit", "--quiet", "-m", "newer release");
    git(root, "switch", "--quiet", "work");
    write(root, "committed.ts", "ours\n");
    git(root, "commit", "--quiet", "-am", "ours");
    return root;
  };

  it("sees committed, uncommitted and untracked changes since the release we are on", () => {
    const root = repository("local");
    write(root, "edited.ts", "ours\n");
    NodeFS.rmSync(NodePath.join(root, "deleted.ts"));
    write(root, "untracked.ts", "ours\n");

    const problems = checkSeams(root);

    expect(problems.map((problem) => problem.split(":")[0])).toEqual([
      "committed.ts",
      "deleted.ts",
      "edited.ts",
      "untracked.ts",
    ]);
  });

  it("uses origin/upstream when there is no local upstream branch", () => {
    const root = repository("remote-only");
    git(root, "update-ref", "refs/remotes/origin/upstream", "upstream");
    git(root, "branch", "--quiet", "-D", "upstream");

    expect(checkSeams(root).map((problem) => problem.split(":")[0])).toEqual(["committed.ts"]);
  });

  it("says what to do when neither upstream branch exists", () => {
    const root = repository("no-upstream");
    git(root, "branch", "--quiet", "-D", "upstream");

    expect(() => checkSeams(root)).toThrow("git fetch origin upstream");
  });
});
