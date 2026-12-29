import { expect, it } from "@effect/vitest";

import { firstChangedLine, isInLfs, lfsSumIn, linesChanged } from "./patch-lines.ts";

const small = "version https://git-lfs.github.com/spec/v1";
const [a, b] = [`oid sha256:${"a".repeat(64)}`, `oid sha256:${"b".repeat(64)}`];
const more = [0, 1].map((at) => ` ext-${at}-foo sha256:${"c".repeat(64)}\n`).join("");
// Git shows three lines after a change. Here nobody can see whether the file goes on after them.
const [longer, goesOn] = [` ${small}\n${more}-${a}\n+${b}\n size 9\n`, " \n \n"];
it.each([
  ["a file with more in its text", `@@ -1,5 +1,5 @@\n${longer}`, true],
  ["the middle of a longer file", `@@ -40,5 +40,5 @@\n${longer}`, false],
  ["the middle of one that goes on", `@@ -40,7 +40,7 @@\n${longer}${goesOn}`, false],
  ["the beginning of one that goes on", `@@ -1,7 +1,7 @@\n${longer}${goesOn}`, false],
  ["a new file", `@@ -0,0 +1,3 @@\n+${small}\n+${a}\n+size 9\n`, true],
  ["a file that is gone", `@@ -1,3 +0,0 @@\n-${small}\n-${a}\n-size 9\n`, true],
  ["a changed file", `@@ -1,3 +1,3 @@\n ${small}\n-${a}\n+${b}\n size 9\n`, true],
  ["words that went into Git LFS", `@@ -1 +1,3 @@\n-words\n+${small}\n+${a}\n+size 9\n`, false],
  ["words that came out of it", `@@ -1,3 +1 @@\n-${small}\n-${a}\n-size 9\n+words\n`, false],
  ["more after such a text", `@@ -0,0 +1,4 @@\n+${small}\n+${a}\n+size 9\n+rm -rf\n`, false],
  ["more after a lone \\r", `@@ -0,0 +1,3 @@\n+${small}\n+${a}\rrm\n+size 9\n`, false],
  ["a patch that was cut there", `@@ -0,0 +1,4 @@\n+${small}\n+${a}\n+size 9\n`, false],
  ["a size that goes on", `@@ -0,0 +1,3 @@\n+${small}\n+${a}\n+size ${"1".repeat(2000)}\n`, false],
  ["a second part", `@@ -1,2 +1,3 @@\n ${small}\n+${a}\n size 9\n@@ -9 +9 @@\n-a\n+b\n`, false],
  ["a page that tells of it", `@@ -4,2 +4,3 @@\n It looks so:\n ${small}\n+More.\n`, false],
])("knows the small text of Git LFS from %s: %s", (_what, patch, expected) => {
  expect(isInLfs(`diff --git a/a.png b/a.png\n--- a/a.png\n+++ b/a.png\n${patch}`)).toBe(expected);
});

it("reads the sum out of each text that Git LFS writes, and out of nothing else", () => {
  const [sum, rest] = ["a".repeat(64), `${a}\nsize 9\n`];
  const older = "version https://hawser.github.com/spec/v1";
  const texts = [`${small}\n${rest}`, `${older}\n${rest}`, `${small}\n${rest}\n`];
  expect([...texts, `${small}\next-0-foo sha256:${sum}\n${rest}`].map(lfsSumIn)).toEqual(
    Array.from({ length: 4 }, () => sum),
  );
  const others = [`${small}\n`, `version 2\n${rest}`, `${small}\nrm -rf /\n${rest}`];
  expect([...others, `#\n${small}\n${rest}`].map(lfsSumIn)).toEqual([null, null, null, null]);
});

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

it.each(["\r", "\u2028", "\u2029", "\u0085", "\f"])("begins no line after %j, as git", (sign) => {
  expect(linesChanged(`It writes${sign}@@ -1 +1 @@`)).toBeNull();
  const patch = `@@ -1 +1,2 @@\n-a${sign}@@ -9 +9 @@${sign}-b\n+c${sign}diff --git a/x b/x${sign}+d\n+e\n`;
  expect(linesChanged(patch)).toEqual({ added: 2, removed: 1 });
  expect(firstChangedLine(patch)).toBe(1);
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
