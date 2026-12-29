import { expect, it } from "vite-plus/test";

import { noLinesWords } from "./file-words.ts";
import { alikeWords, noPictureWords, pictureSize } from "./picture-words.ts";

it("gives the size of a picture in points and in bytes, as far as that is known", () => {
  expect(pictureSize({ width: 640, height: 380, bytes: 41_984 })).toBe("640 × 380, 41 KB");
  expect(pictureSize({ width: null, height: null, bytes: 7_340_032 })).toBe("7 MB");
  expect(pictureSize({ width: null, height: null, bytes: null })).toBe("");
});

it("says why there is no picture, and nothing where no file was", () => {
  expect(noPictureWords("tooLarge")).toBe("This picture is too large to show here.");
  expect(noPictureWords("inLfs")).toContain("Git LFS");
  expect(noPictureWords("notThere")).toBe("");
  // A whole picture of another kind can have the wrong ending.
  expect(noPictureWords("damaged")).toBe(
    "This is no PNG, JPEG, GIF or WebP picture, or it is damaged.",
  );
});

it("says what two pictures do not tell when they look the same", () => {
  const [width, height, bytes] = [640, 380, 42_000];
  const picture = { type: "image/png", width, height, bytes, data: "AAEC" } as const;
  const other = { ...picture, data: "AAED" };
  expect(alikeWords({ before: picture, now: picture }, { isMoved: false })).toBe(
    "Only the rights of this file changed. The picture is the same.",
  );
  expect(alikeWords({ before: picture, now: picture }, { isMoved: true })).toBe(
    "The picture itself is the same.",
  );
  const differ = "These two pictures are not the same, even where you see no difference.";
  expect(alikeWords({ before: picture, now: other }, { isMoved: false })).toBe(differ);
  // Both say 41 KB below the picture, so the person cannot see that either.
  const longer = { ...other, bytes: 42_010 };
  expect(pictureSize(longer)).toBe(pictureSize(picture));
  expect(alikeWords({ before: picture, now: longer }, { isMoved: false })).toBe(differ);
  const none = { noPicture: "tooLarge", width, height, bytes } as const;
  for (const now of [
    none,
    { ...other, width: 641 },
    { ...other, height: 1 },
    { ...other, bytes: 52_000 },
  ]) {
    expect(alikeWords({ before: picture, now }, { isMoved: false })).toBe("");
  }
});

it("says of a picture that nobody kept nothing about lines", () => {
  expect(noLinesWords("notKnown", "a/b.PNG")).not.toContain("line");
  expect(noLinesWords("notKnown", "a/b.ts")).toContain("its changed lines are not known");
  expect(noLinesWords("inLfs", "a/b.mp4")).toContain("Git LFS");
});
