import { describe, expect, it } from "vite-plus/test";

import { item, says } from "./fixtures/logExamples";
import { withShortPaths } from "./shortPaths";

const edit = item("one", 1, {
  type: "file_change",
  fileName: "/runs/one/files/src/a.ts",
  changes: [
    { operation: "move", oldPath: "/runs/one/files/src/b.ts", path: "/runs/one/files/src/a.ts" },
    { operation: "update", path: "/elsewhere/c.ts" },
  ],
});

describe("the paths of an edit", () => {
  it("begin at the folder of the run, and stay whole outside of it", () => {
    expect(withShortPaths(edit, "/runs/one/files").item).toMatchObject({
      fileName: "src/a.ts",
      changes: [
        { oldPath: "src/b.ts", path: "src/a.ts" },
        { operation: "update", path: "/elsewhere/c.ts" },
      ],
    });
  });

  it.each([
    ["C:\\Users\\mira\\run\\files", "C:\\Users\\mira\\run\\files\\src\\a.ts", "src\\a.ts"],
    ["C:\\Users\\mira\\run\\files", "c:/Users/mira/run/files/src/a.ts", "src/a.ts"],
    ["\\\\server\\runs\\files", "\\\\server\\runs\\files\\a.ts", "a.ts"],
    ["C:\\run\\files", "C:\\run\\files-old\\a.ts", "C:\\run\\files-old\\a.ts"],
    ["/runs/One", "/runs/one/a.ts", "/runs/one/a.ts"],
  ])("begin at the folder on Windows too: %s", (folder, path, short) => {
    const one = item("one", 1, {
      type: "file_change",
      fileName: path,
      changes: [{ operation: "update", path }],
    });
    expect(withShortPaths(one, folder).item).toMatchObject({
      fileName: short,
      changes: [{ path: short }],
    });
  });

  it("are the same line each time, so that nothing is drawn anew", () => {
    const once = withShortPaths(edit, "/runs/one/files");
    expect(withShortPaths(edit, "/runs/one/files")).toBe(once);
  });

  it("stay as they are while nobody knows the folder, and in all other lines", () => {
    expect(withShortPaths(edit, null)).toBe(edit);
    const words = says("one", 2, "/runs/one/files/src/a.ts");
    expect(withShortPaths(words, "/runs/one/files")).toBe(words);
  });
});
