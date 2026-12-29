import { CheckpointScopeId } from "@combraton-base/contracts";
import { describe, expect, it } from "vite-plus/test";

import { changesOf, folderOf } from "./answerChanges";

const file = (path: string) => ({ path, kind: "modified", additions: 2, deletions: 1 });

describe("what an answer changed", () => {
  it("has the files of its folder, and those of other repositories with the way there", () => {
    const docs = {
      scopeId: CheckpointScopeId.make("docs"),
      name: "docs",
      repositoryPath: "/work/docs",
      cwd: "/work/docs",
      relativePath: "../docs",
      files: [file("read.md")],
      baselineMissing: false,
    };
    expect(changesOf({ files: [file("src/a.ts")], repositories: [docs] })).toEqual({
      count: 2,
      added: 4,
      removed: 2,
      files: [
        { path: "src/a.ts", added: 2, removed: 1, isElsewhere: false },
        { path: "../docs/read.md", added: 2, removed: 1, isElsewhere: true },
      ],
    });
  });
});

describe("the folder of a chat", () => {
  it("opens only when it is the folder of the project", () => {
    const chat = { projectId: "shop", worktreePath: null, isQuick: false };
    expect(folderOf(chat).place).toEqual({ kind: "project", projectId: "shop" });
    const own = folderOf({ ...chat, worktreePath: "/copies/shop" });
    expect(own.place).toBeNull();
    expect(own.note).toContain("a folder of its own");
    const quick = folderOf({ ...chat, isQuick: true });
    expect(quick.place).toBeNull();
    expect(quick.note).toContain("no project");
  });
});
