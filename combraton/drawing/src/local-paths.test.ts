import { describe, expect, it } from "vite-plus/test";

import { withoutLocalPaths } from "./local-paths.ts";

describe("a text without the paths of this computer", () => {
  it("keeps what is around them, and the files of the project", () => {
    const text = "Wrote ~/a.md, /Users/ana/my plans/b.md and file:///srv/c.md after src/home/d.ts";
    expect(withoutLocalPaths(text)).toBe(
      "Wrote [hidden] [hidden] and [hidden] after src/home/d.ts",
    );
  });

  it("finds one between the signs of slanted words", () => {
    expect(withoutLocalPaths("_/Users/ana/b.md_ or _~/b.md_")).toBe("_[hidden] or _[hidden]");
    expect(withoutLocalPaths("GET /users/1 of a_b/c")).toBe("GET /users/1 of a_b/c");
  });

  const filled = (words: string) => words.repeat(Math.ceil(200_000 / words.length));
  // oxlint-disable-next-line combraton/no-test-timeout-or-unreasoned-skip -- It waits for nothing: the limit is what this proves.
  it.each(["/", "~", "file:/", "/Users/ana ", "/Users a/", "~/a b", "C:", "\\\\a", "word "])(
    "takes less than 100 ms for 200,000 letters: %s",
    (words) => {
      expect(withoutLocalPaths(filled(words)).length).toBeLessThanOrEqual(filled(words).length * 5);
    },
    100,
  );
});
