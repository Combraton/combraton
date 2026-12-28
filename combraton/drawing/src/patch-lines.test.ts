import { expect, it } from "@effect/vitest";

import { firstChangedLine, linesChanged } from "./patch-lines.ts";

it("counts the lines that came and went, and not the head of a file", () => {
  const patch = [
    "diff --git a/a.sql b/a.sql",
    "--- a/a.sql",
    "+++ b/a.sql",
    "@@ -1,2 +1,3 @@",
    " kept",
    "--- an old comment",
    "+++ a new one",
    "+more",
    "diff --git a/b.sql b/b.sql",
    "--- /dev/null",
    "+++ b/b.sql",
    "@@ -0,0 +1 @@",
    "+last",
  ].join("\n");
  expect(linesChanged(patch)).toEqual({ added: 3, removed: 1 });
  expect(linesChanged("The file has been updated.")).toBeNull();
});

it.each([
  [
    "after the lines around it",
    "@@ -40,5 +42,6 @@ function a() {\n one\n two\n three\n+new\n four",
    45,
  ],
  ["at a line that went", "@@ -10,3 +10,2 @@\n one\n-two\n three", 11],
  ["in a new file", "--- /dev/null\n+++ b/a.ts\n@@ -0,0 +1 @@\n+one", 1],
  ["in a file that is empty now", "@@ -1,2 +0,0 @@\n-one\n-two", 1],
  ["nowhere without a part", "Binary files a/a.png and b/a.png differ", null],
])("finds the first changed line %s", (_where, patch, line) => {
  expect(firstChangedLine(patch)).toBe(line);
});
