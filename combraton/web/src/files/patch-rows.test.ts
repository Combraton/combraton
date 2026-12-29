import { describe, expect, it } from "vite-plus/test";

import { placesOf } from "./patch-rows.ts";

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

  it("are none in a text without a change", () => {
    expect(placesOf("")).toEqual([]);
    expect(placesOf("Binary files a/a.png and b/a.png differ\n")).toEqual([]);
  });
});
