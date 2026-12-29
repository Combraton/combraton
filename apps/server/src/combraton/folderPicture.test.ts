// Which bytes are a picture for the page, whatever the file is called.
import { describe, expect, it } from "vite-plus/test";

import { pictureIn } from "./folderPicture.ts";
import { gifOf, pngOf } from "./folderPicture.testkit.ts";

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 1, 0x7c, 2, 0x80, 0, 0, 0]);
const webp = Buffer.concat([
  Buffer.from("RIFF\0\0\0\0WEBPVP8X\0\0\0\0\0\0\0\0", "latin1"),
  Buffer.from([0x7f, 2, 0, 0x7b, 1, 0]),
]);

describe("the picture in a file", () => {
  it.each([
    ["image/png", pngOf(640, 380)],
    ["image/gif", gifOf(640, 380)],
    ["image/jpeg", jpeg],
    ["image/webp", webp],
  ])("is %s by its first bytes, and comes as it is", (type, file) => {
    const data = file.toString("base64");
    expect(pictureIn(file)).toEqual({ type, width: 640, height: 380, bytes: file.length, data });
    // A piece of a larger buffer is only that piece.
    const inside = Buffer.concat([Buffer.from("before"), file]).subarray(6);
    expect(pictureIn(new Uint8Array(inside.buffer, inside.byteOffset, inside.length))).toEqual(
      pictureIn(file),
    );
  });

  it.each([
    ["a page", "<!doctype html><script>alert(1)</script>"],
    ["a drawing in text", '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'],
    ["a secret", "SECRET=1\n"],
    ["nothing", ""],
    ["only the first letters of a picture", "\x89PNG\r\n"],
  ])("is not there in %s", (_what, text) => {
    const file = Buffer.from(text, "latin1");
    const none = { noPicture: "notPicture", width: null, height: null, bytes: file.length };
    expect(pictureIn(file)).toEqual(none);
  });

  it("is too large with very many points, also in a small file", () => {
    expect(pictureIn(pngOf(8000, 5000))).toMatchObject({ type: "image/png" });
    expect(pictureIn(pngOf(8001, 5000))).toEqual({
      noPicture: "tooLarge",
      width: 8001,
      height: 5000,
      bytes: 33,
    });
  });

  it("is in Git LFS when git has only its small text", () => {
    const text = "version https://git-lfs.github.com/spec/v1\noid sha256:aa\nsize 41984\n";
    // The size would be that of the small text.
    const none = { noPicture: "inLfs", width: null, height: null, bytes: null };
    expect(pictureIn(Buffer.from(text))).toEqual(none);
  });
});
