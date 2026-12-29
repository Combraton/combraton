import { expect, it } from "vite-plus/test";

import { noLinesWords } from "./file-words.ts";
import { noPictureWords, pictureSize } from "./picture-words.ts";

it("gives the size of a picture in points and in bytes, as far as that is known", () => {
  expect(pictureSize({ width: 640, height: 380, bytes: 41_984 })).toBe("640 × 380, 41 KB");
  expect(pictureSize({ width: null, height: null, bytes: 7_340_032 })).toBe("7 MB");
  expect(pictureSize({ width: null, height: null, bytes: null })).toBe("");
});

it("says why there is no picture, and nothing where no file was", () => {
  expect(noPictureWords("tooLarge")).toBe("This picture is too large to show here.");
  expect(noPictureWords("inLfs")).toContain("Git LFS");
  expect(noPictureWords("notThere")).toBe("");
});

it("says of a picture that nobody kept nothing about lines", () => {
  expect(noLinesWords("notKnown", "a/b.PNG")).not.toContain("line");
  expect(noLinesWords("notKnown", "a/b.ts")).toContain("its changed lines are not known");
  expect(noLinesWords("inLfs", "a/b.mp4")).toContain("Git LFS");
});
