import { describe, expect, it } from "vite-plus/test";

import { endsWords, placesOf } from "./patch-rows.ts";

const patch = `diff --git a/a.ts b/a.ts
--- a/a.ts
+++ b/a.ts
@@ -3,3 +3,4 @@ function a() {
 one
-two
+2
+--- 3
 four
\\ No newline at end of file
@@ -20 +21 @@
-x
+2
`;

describe("the places of a patch", () => {
  it("have each line with its number, before for one that went and else now", () => {
    const [first, second] = placesOf(patch);
    expect(first?.lines.map(({ sign, number, text }) => `${number}${sign}${text}`)).toEqual([
      "3 one",
      "4-two",
      "4+2",
      "5+--- 3",
      "6 four",
    ]);
    expect(second?.start).toBe(20);
    expect(second?.lines.map(({ number }) => number)).toEqual([20, 21]);
  });

  it("give every line another key, and the same one when something comes above it", () => {
    const keysOf = (text: string) => placesOf(text).flatMap(({ lines }) => lines.map((l) => l.key));
    const keys = keysOf(patch);
    expect(new Set(keys).size).toBe(keys.length);
    const later = keysOf(patch.replace("@@ -3", "@@ -1 +1,2 @@\n-a\n+b\n+c\n@@ -3"));
    expect(later.filter((key) => keys.includes(key))).toEqual(keys);
  });

  it("have no sign for the end of a line, as Windows writes it", () => {
    const [place] = placesOf("@@ -1,2 +1,2 @@\n one\r\n-two\r\n+zwei\r\n");
    expect(place?.lines.map(({ text }) => text)).toEqual(["one", "two", "zwei"]);
  });

  it("keep such a sign where it is no end", () => {
    const patch = "@@ -1 +1,2 @@\n-a\rb\r\n+a\rc\r\n+last\r\n\\ No newline at end of file\n";
    expect(placesOf(patch)[0]?.lines.map(({ text }) => text)).toEqual(["a\rb", "a\rc", "last\r"]);
  });

  it("have the head of a second part of the file nowhere, as when it became a link", () => {
    const second = "diff --git a/a.ts b/a.ts\nnew file mode 120000\n--- /dev/null\n+++ b/a.ts\n";
    const places = placesOf(`@@ -1 +0,0 @@\n-one\n${second}@@ -0,0 +1 @@\n+two\n`);
    const shown = places.map(({ lines }) => lines.map(({ sign, text }) => `${sign}${text}`));
    expect(shown).toEqual([["-one"], ["+two"]]);
  });

  it("are none in a text without a change", () => {
    expect(placesOf("")).toEqual([]);
    expect(placesOf("Binary files a/a.png and b/a.png differ\n")).toEqual([]);
  });
});

describe("the ends of the lines", () => {
  const only = "In some lines, only the line end changed.";
  it.each([
    ["all as on Windows", " a\r\n-b\r\n+c\r\n", ""],
    ["all as elsewhere", " a\n-b\n+c\n", ""],
    ["the last line without one", " a\r\n-b\r\n+c\n\\ No newline at end of file\n", ""],
    ["only the end is another one", " a\n-b\n+b\r\n", only],
    ["only the last end is new", "-b\n\\ No newline at end of file\n+b\n", only],
    [
      "another end and other words",
      " a\n-b\n+c\r\n",
      "These lines do not all end in the same way.",
    ],
  ])("%s", (_what, lines, words) => {
    expect(endsWords(placesOf(`@@ -1,2 +1,2 @@\n${lines}`))).toBe(words);
  });
});
