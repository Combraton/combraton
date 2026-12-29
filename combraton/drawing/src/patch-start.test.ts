import { expect, it } from "@effect/vitest";

import { firstLines } from "./patch-start.ts";

const head = "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n";
const added = (count: number) => Array.from({ length: count }, (_, at) => `+line ${at}\n`).join("");

it("leaves a patch as it is that a page can show", () => {
  const text = `${head}@@ -1 +1,3 @@\n one\n${added(2)}`;
  expect(firstLines({ text, isWhole: true })).toEqual({ patch: text, isCut: false });
  const open = text.slice(0, -1);
  expect(firstLines({ text: open, isWhole: true })).toEqual({ patch: open, isCut: false });
});

it("gives the first 200 lines of a very long one, with the numbers of what is left", () => {
  const text = `${head}@@ -1,2 +1,2 @@ a()\n-old\n+new\n kept\n@@ -9 +9,9000 @@\n kept\n${added(8999)}`;
  const found = firstLines({ text, isWhole: true });
  expect(found?.isCut).toBe(true);
  const lines = found?.patch.split("\n") ?? [];
  expect(lines.slice(3, 9)).toEqual([
    "@@ -1,2 +1,2 @@ a()",
    "-old",
    "+new",
    " kept",
    "@@ -9,1 +9,197 @@",
    " kept",
  ]);
  expect(lines.slice(-2)).toEqual(["+line 195", ""]);
});

it.each(["\r", "\u2028", "\u2029", "\u0085", "\f"])("counts no line at %j, as git", (sign) => {
  const line = `+one${sign}@@ -7 +7 @@${sign}+two\n`;
  const text = `${head}@@ -0,0 +1,9000 @@\n${line.repeat(9000)}`;
  const start = `${head}@@ -0,0 +1,200 @@\n${line.repeat(200)}`;
  expect(firstLines({ text, isWhole: true })).toEqual({ patch: start, isCut: true });
});

it("takes no half line of one that was cut off, and none is no patch", () => {
  const cut = firstLines({ text: `${head}@@ -0,0 +1,9 @@\n+one\n+tw`, isWhole: false });
  expect(cut).toEqual({ patch: `${head}@@ -0,0 +1,1 @@\n+one\n`, isCut: true });
  expect(firstLines({ text: `${head}@@ -0,0 +1 @@\n+a very lo`, isWhole: false })).toBeNull();
  expect(firstLines({ text: "old mode 100644\nnew mode 100755\n", isWhole: true })).toBeNull();
});
