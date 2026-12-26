import { expect, it } from "@effect/vitest";

import { linesChanged } from "./patch-lines.ts";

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
