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

describe("changeOfFile", () => {
  it.each([
    ["src/a.ts", null],
    [long, "This file is new."],
    ["old.ts", "This file was deleted."],
    ["two.ts", "Its name was one.ts."],
  ])("shows the lines of %s, and says what they do not", (path, note) => {
    const { note: said, file } = changeOfFile(all, path);
    expect(said).toBe(note);
    expect(file?.name).toBe(path);
  });

  it.each([
    ["after.ts", "Its name was before.ts. Nothing in it changed."],
    ["sign.png", "There are no lines to show, because it is empty or not text."],
    ["other.ts", "The change of this file could not be found."],
  ])("says why there are no lines of %s", (path, note) => {
    expect(changeOfFile(all, path)).toEqual({ note, file: null });
  });

  it("says when the server has cut the change", () => {
    const cut = diffOf(`${patches.deleted}${patches.changed}${CHECKPOINT_DIFF_TRUNCATED_MARKER}`);
    expect(changeOfFile(cut, "old.ts").note).toBe("This file was deleted.");
    expect(changeOfFile(cut, "src/a.ts").note).toBe(
      "This change is large, so only its beginning is shown.",
    );
    expect(changeOfFile(cut, "sign.png").note).toBe("This change is too large to show here.");
  });

  it("finds a file of another repository by the way to it", () => {
    const diff = diffOf("", {
      repositories: [
        { name: "docs", repositoryPath: "/docs", relativePath: "../docs", diff: patches.changed },
      ],
    });
    expect(changeOfFile(diff, "../docs/src/a.ts").file?.hunks).toHaveLength(1);
  });
});
