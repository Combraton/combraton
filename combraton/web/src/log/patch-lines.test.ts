import { expect, it } from "vite-plus/test";

import { countLines } from "./patch-lines.ts";

it("counts the lines that came and went, and not the heads of the files", () => {
  const patch = [
    "diff --git a/a.sql b/a.sql",
    "--- a/a.sql",
    "+++ b/a.sql",
    "@@ -1,3 +1,3 @@",
    " kept",
    "--- an old comment",
    "+++ a new one",
    "+more",
    "@@ -9 +9,2 @@",
    "+last",
    "\\ No newline at end of file",
  ].join("\n");
  const files = [
    { path: "a.sql", how: "changed", patch },
    { path: "b.png", how: "added", patch: null },
  ] as const;
  expect(countLines(files)).toEqual({ files: 2, added: 3, removed: 1 });
  expect(countLines([])).toEqual({ files: 0, added: 0, removed: 0 });
});
