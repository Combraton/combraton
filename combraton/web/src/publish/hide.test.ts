import { describe, expect, it } from "@effect/vitest";

import { hiderOf, leakingFiles, leaksIn } from "./hide.ts";

const hide = {
  folders: ["/Users/mira/shop", "/Users/mira"],
  chats: ["test", "Pickup trouble"],
  chatSteps: [],
};

describe("what others may not read", () => {
  it.each([
    "/Users/someone/x.ts",
    "/home/dev/shop/a.ts",
    "~/notes.txt",
    "~mira/notes.txt",
    "D:\\work\\shop\\a.ts",
    "d:/work/a.ts",
    "\\\\server\\share\\a.ts",
    "file:///srv/a.ts",
    "/private/var/x",
    "-Users-mira-shop",
    "/users/MIRA/shop/a.ts",
  ])("a path of this computer: %s", (path) => {
    const text = `See ${path} there`;
    expect(hiderOf([text], hide, null)(text)).not.toContain(path);
    expect(leaksIn(text, hide)).toContain("a path of this computer");
  });

  it.each([
    "GET /api/parcels answers with 500",
    "src/home/index.ts and ./tmp/a.ts",
    "and/or, 1/2, https://example.com/home/x",
    "The latest contest",
  ])("nothing of the project itself: %s", (text) => {
    expect(hiderOf([text], hide, null)(text)).toBe(text);
    expect(leaksIn(text, hide)).toEqual([]);
  });

  it("the name of a chat as whole words, in any case, and what looks like a key", () => {
    expect(leaksIn("As in PICKUP trouble.", hide)).toEqual(["the name of a chat"]);
    expect(leaksIn(`Use ghp_${"a1".repeat(12)}`, hide)).toEqual(["a key or a password"]);
  });

  it("names the files whose new lines tell of this computer, and not those that lost such a line", () => {
    const file = (path: string, line: string) =>
      ({ path, how: "changed", patch: `--- a/x\n+++ b/x\n@@ -1 +1 @@\n${line}\n` }) as const;
    const files = [
      file("a.ts", '+const at = "/Users/mira/shop/data";'),
      file("b.ts", "-/Users/mira/shop"),
      file("c.ts", "+token: string"),
      file("d.ts", `+AKIA${"ABCD".repeat(4)}`),
      { path: "e.png", how: "added", patch: null } as const,
    ];
    expect(leakingFiles(files, hide)).toEqual(["a.ts", "d.ts"]);
  });
});
