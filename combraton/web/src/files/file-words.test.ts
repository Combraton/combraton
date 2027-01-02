import { describe, expect, it } from "vite-plus/test";

import {
  belowWords,
  linesLong,
  linesShort,
  many,
  nameAndFolder,
  noNumbers,
  placeWords,
  sizeWords,
} from "./file-words.ts";

describe("the words about changed files", () => {
  it("count in numbers that can be read", () => {
    expect([many(0, "file"), many(1, "file"), many(2431, "file")]).toEqual([
      "0 files",
      "1 file",
      "2,431 files",
    ]);
    const both = { added: 1, removed: 48_210 };
    expect([linesShort(both), linesLong(both)]).toEqual([
      "+1 −48,210",
      "1 line added, 48,210 removed",
    ]);
    const gone = { added: 0, removed: 1 };
    expect([linesShort(gone), linesLong(gone)]).toEqual(["−1", "1 line removed"]);
    expect(linesShort({ added: 0, removed: 0 }) + linesLong({ added: 0, removed: 0 })).toBe("");
  });

  it("part a name from its folder, and show signs that nobody sees", () => {
    expect(nameAndFolder("a.ts")).toEqual({ name: "a.ts", folder: "" });
    expect(nameAndFolder("../b/src/ü a.ts")).toEqual({ name: "ü a.ts", folder: "../b/src" });
    expect(nameAndFolder("a\u202Est.ts").name).not.toContain("\u202E");
  });

  it("say what has no lines", () => {
    const none = { added: null, removed: null };
    expect(noNumbers({ path: "a/B.PNG", ...none })).toBe("Picture");
    expect(noNumbers({ path: "png", ...none })).toBe("Not text");
    expect(noNumbers({ path: "a.mp4", ...none, inLfs: true })).toBe("Git LFS");
    expect(noNumbers({ path: "a.png", ...none, inLfs: true })).toBe("Picture");
    expect(noNumbers({ path: "a.png", added: 0, removed: 0 })).toBeNull();
  });

  it("say how large a file is, as far as that is known", () => {
    expect(sizeWords({ bytesBefore: null, bytesNow: null })).toBe("");
    expect(sizeWords({ bytesBefore: null, bytesNow: 1 })).toBe("It has 1 byte.");
    expect(sizeWords({ bytesBefore: 2048, bytesNow: null })).toBe("It had 2 KB.");
    expect(sizeWords({ bytesBefore: 0, bytesNow: 1_600_000 })).toBe(
      "It had 0 bytes and has 1.5 MB now.",
    );
  });

  it("speak of Merge only where one path can be merged", () => {
    const place = { kind: "copy", folder: "/a" } as const;
    expect(placeWords(place, { hasFiles: true, paths: 1 })).toContain("until you press Merge");
    expect(placeWords(place, { hasFiles: false, paths: 2 })).toContain("take one of the paths");
    const gone = { kind: "project", folder: null } as const;
    expect(placeWords(gone, { hasFiles: true, paths: 1 })).toContain("nothing opens from here");
  });

  it("say what is left out", () => {
    expect(belowWords({ count: 2431, shown: 2000 }, "removed")).toBe(
      "Only the first 2,000 of 2,431 files are listed. Files that git ignores are not listed.",
    );
    expect(belowWords({ count: 0, shown: 0 }, "copy")).toBe(
      "Files that git ignores are not listed.",
    );
  });
});
