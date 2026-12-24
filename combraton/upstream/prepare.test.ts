// oxlint-disable effecttsgo/node-builtin-import -- builds small git repositories on disk
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { prepareTree, renameFiles } from "./prepare.ts";
import { recordReleases } from "./record-release.ts";

const temporary = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "prepare-"));
// The script makes commits itself, so the name comes from outside.
beforeAll(() => {
  for (const who of ["AUTHOR", "COMMITTER"]) {
    vi.stubEnv(`GIT_${who}_NAME`, "Test");
    vi.stubEnv(`GIT_${who}_EMAIL`, "test@example.com");
  }
});
afterAll(() => {
  vi.unstubAllEnvs();
  NodeFS.rmSync(temporary, { recursive: true, force: true });
});

const SEAMS = `## Left out

| Path | Why |
| --- | --- |
| \`apps/mobile/\` | A phone app. |
| \`old.ts\` | T3 has removed it since. |
`;

function temporaryRepository(name: string) {
  const root = NodePath.join(temporary, name);
  NodeFS.mkdirSync(root);
  const git = (...args: ReadonlyArray<string>) =>
    NodeChildProcess.execFileSync("git", args, { cwd: root, encoding: "utf8" });
  git("init", "--quiet", "--initial-branch=upstream");
  // Ours, so no release holds it.
  NodeFS.mkdirSync(NodePath.join(root, "combraton/docs"), { recursive: true });
  NodeFS.writeFileSync(NodePath.join(root, "combraton/docs/SEAMS.md"), SEAMS);
  NodeFS.writeFileSync(NodePath.join(root, ".git/info/exclude"), "combraton/\n");
  return { root, git };
}

type Repository = ReturnType<typeof temporaryRepository>;

function release({ root, git }: Repository, version: string, files: Record<string, string>) {
  for (const [path, content] of Object.entries(files)) {
    NodeFS.mkdirSync(NodePath.dirname(NodePath.join(root, path)), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(root, path), content);
  }
  git("add", "--all");
  git("commit", "--quiet", "-m", `upstream: T3 Code ${version} (abc)`);
}

const filesOf = ({ git }: Repository, tree: string) =>
  git("ls-tree", "-r", "--name-only", tree).trim().split("\n");

describe("prepareTree", () => {
  it("renames paths and text, leaves folders out, and keeps pictures byte for byte", () => {
    const repository = temporaryRepository("prepare");
    release(repository, "v1.0.0", {
      LICENSE: "Copyright T3 Tools Inc\n",
      "apps/mobile/App.tsx": "phone",
      "apps/server/src/t3Mcp.ts": 'export const name = "T3 Code";\n',
      "assets/t3.png": "T3 Code\0",
    });

    const { tree } = prepareTree(repository.root, "HEAD");

    expect(filesOf(repository, tree)).toEqual([
      "LICENSE",
      "apps/server/src/combratonMcp.ts",
      "assets/combraton.png",
    ]);
    expect(repository.git("show", `${tree}:apps/server/src/combratonMcp.ts`)).toBe(
      'export const name = "Combraton";\n',
    );
    expect(repository.git("show", `${tree}:assets/combraton.png`)).toBe("T3 Code\0");
  });

  it("breaks lines that our name makes too long, but not in a file that was not formatted", () => {
    const repository = temporaryRepository("format");
    const line =
      'export const tool = call("t3_thread_read", "t3_thread_list", "t3_thread_wait", 12345);\n';
    release(repository, "v1.0.0", { "a.ts": line, "b.ts": `${line}export  const b = 1\n` });

    const { tree } = prepareTree(repository.root, "HEAD");

    expect(repository.git("show", `${tree}:a.ts`).split("\n")).toHaveLength(7);
    expect(repository.git("show", `${tree}:b.ts`)).toContain('"combraton_thread_wait", 12345);\n');
  });

  it("changes nothing the second time", () => {
    const repository = temporaryRepository("twice");
    release(repository, "v1.0.0", { "t3.ts": 'export const name = "T3 Code";\n' });
    const { tree: first } = prepareTree(repository.root, "HEAD");
    const again = repository.git("commit-tree", first, "-m", "prepared").trim();

    expect(prepareTree(repository.root, again).tree).toBe(first);
  });

  it("refuses two files that would become one", () => {
    const file = (path: string) => ({ mode: "100644", id: "0", path, text: "" });

    expect(() => renameFiles([file("t3.ts"), file("combraton.ts")])).toThrow(
      "t3.ts and combraton.ts would both become combraton.ts",
    );
  });
});

describe("recordReleases", () => {
  it("adds one commit per release, and none for a release it already has", () => {
    const repository = temporaryRepository("record");
    release(repository, "v1.0.0", { "a.ts": 'export const a = "T3 Code";\n' });
    release(repository, "v2.0.0", { "a.ts": 'export const b = "T3 Code";\n' });

    expect(recordReleases(repository.root).added).toHaveLength(2);
    release(repository, "v3.0.0", { "a.ts": 'export const c = "T3 Code";\n' });
    expect(recordReleases(repository.root).added).toEqual(["upstream: T3 Code v3.0.0 (abc)"]);
    expect(recordReleases(repository.root).added).toEqual([]);
    expect(repository.git("show", "upstream-renamed:a.ts")).toBe('export const c = "Combraton";\n');
    expect(repository.git("rev-list", "--count", "upstream-renamed").trim()).toBe("3");
  });

  it("names the rows of SEAMS.md that leave out nothing", () => {
    const repository = temporaryRepository("unused");
    release(repository, "v1.0.0", { "a.ts": "", "apps/mobile/App.tsx": "phone" });

    expect(recordReleases(repository.root).unused).toEqual(["old.ts"]);
  });

  it("adds the last release again when the rules gave another tree before", () => {
    const repository = temporaryRepository("rules");
    release(repository, "v1.0.0", { "a.ts": 'export const a = "T3 Code";\n' });
    recordReleases(repository.root);
    const message = repository.git("log", "-1", "--format=%B", "upstream-renamed");
    const before = repository.git("commit-tree", "HEAD^{tree}", "-m", message).trim();
    repository.git("update-ref", "refs/heads/upstream-renamed", before);

    expect(recordReleases(repository.root).added).toHaveLength(1);
    expect(repository.git("rev-parse", "upstream-renamed^").trim()).toBe(before);
    expect(repository.git("show", "upstream-renamed:a.ts")).toContain("Combraton");
  });
});
