import {
  CHECKPOINT_DIFF_TRUNCATED_MARKER,
  ThreadId,
  type OrchestrationGetTurnDiffResult,
} from "@combraton-base/contracts";
import { describe, expect, it } from "vite-plus/test";

import { changeOfFile } from "./changeOfFile";

const long = `src/${"a-long-folder/".repeat(20)}name with spaces.ts`;
const patches = {
  changed: `diff --git a/src/a.ts b/src/a.ts
index 1111111..2222222 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,2 +1,2 @@
 one
-two
+three
`,
  added: `diff --git a/${long} b/${long}
new file mode 100644
index 0000000..2222222
--- /dev/null
+++ b/${long}\t
@@ -0,0 +1 @@
+one
`,
  deleted: `diff --git a/old.ts b/old.ts
deleted file mode 100644
index 1111111..0000000
--- a/old.ts
+++ /dev/null
@@ -1 +0,0 @@
-one
`,
  moved: `diff --git a/before.ts b/after.ts
similarity index 100%
rename from before.ts
rename to after.ts
`,
  movedAndChanged: `diff --git a/one.ts b/two.ts
similarity index 50%
rename from one.ts
rename to two.ts
index 1111111..2222222 100644
--- a/one.ts
+++ b/two.ts
@@ -1,2 +1,2 @@
 one
-two
+three
`,
  picture: `diff --git a/sign.png b/sign.png
index 1111111..2222222 100644
Binary files a/sign.png and b/sign.png differ
`,
};

const diffOf = (
  diff: string,
  more: Partial<OrchestrationGetTurnDiffResult> = {},
): OrchestrationGetTurnDiffResult => ({
  threadId: ThreadId.make("chat"),
  fromTurnCount: 0,
  toTurnCount: 1,
  diff,
  ...more,
});
const all = diffOf(Object.values(patches).join(""));
const changeOf = (diff: OrchestrationGetTurnDiffResult, path: string) =>
  changeOfFile(diff, { path, added: 2, removed: 1 });

describe("changeOfFile", () => {
  it.each([
    ["src/a.ts", { how: "changed", firstLine: 2, patch: patches.changed }],
    [long, { how: "added", firstLine: 1, note: "This file is new.", patch: patches.added }],
    ["old.ts", { how: "removed", patch: patches.deleted }],
    ["two.ts", { how: "renamed", movedFrom: "one.ts", patch: patches.movedAndChanged }],
  ])("gives the lines of %s alone, and what they do not say", (path, shown) => {
    expect(changeOf(all, path)).toMatchObject({ path, added: 2, isCut: false, ...shown });
  });

  it.each([
    [
      "after.ts",
      { how: "renamed", movedFrom: "before.ts", patch: null, note: "Nothing in it changed." },
    ],
    ["sign.png", { patch: null, note: "There are no lines to show, because it is not text." }],
  ])("says why there are no lines of %s", (path, shown) => {
    expect(changeOf(all, path)).toMatchObject(shown);
  });

  it("never says that a changed file has no lines when it only did not find them", () => {
    const note = "This file changed, but its lines cannot be shown here.";
    expect(changeOf(all, "other.ts")).toMatchObject({ how: null, patch: null, note });
  });

  it.each([
    ["src/a.ts", patches.changed],
    [long, patches.added],
    ["old.ts", patches.deleted],
  ])("says of %s that its lines cannot be shown, when only its head came", (path, patch) => {
    const head = diffOf(patch.slice(0, patch.indexOf("--- ")));
    const note = "This file changed, but its lines cannot be shown here.";
    expect(changeOf(head, path)).toMatchObject({ patch: null, note });
  });

  it("says when the server has cut what the answer changed", () => {
    const cut = diffOf(`${patches.deleted}${patches.changed}${CHECKPOINT_DIFF_TRUNCATED_MARKER}`);
    expect(changeOf(cut, "old.ts")).toMatchObject({ how: "removed", isCut: false });
    const { isCut, note, patch } = changeOf(cut, "src/a.ts");
    expect(isCut).toBe(true);
    expect(note).toBe(
      "This answer changed very much, so only the beginning of this file is known.",
    );
    expect(patch).not.toContain("truncated");
    expect(changeOf(cut, "sign.png").note).toBe("This change is too large to show here.");
  });

  it("does not take a line of a file for the head of the next one", () => {
    const patch = patches.changed.replace("+three", "+diff --git a/old.ts b/old.ts");
    expect(changeOf(diffOf(`${patch}${patches.deleted}`), "src/a.ts").patch).toBe(patch);
  });

  it("finds a file of another repository by the way to it", () => {
    const diff = diffOf("", {
      repositories: [
        { name: "docs", repositoryPath: "/docs", relativePath: "../docs", diff: patches.changed },
      ],
    });
    expect(changeOf(diff, "../docs/src/a.ts").patch).toBe(patches.changed);
  });
});
