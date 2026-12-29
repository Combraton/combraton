// Which bytes are a picture for the page, whatever the file is called.
import { describe, expect, it } from "vite-plus/test";

import { pictureIn } from "./folderPicture.ts";
import { gifOf, jpegOf, pngOf, twoFacedJpeg } from "./folderPicture.testkit.ts";

const webp = Buffer.concat([
  Buffer.from("RIFF\0\0\0\0WEBPVP8X\0\0\0\0\0\0\0\0", "latin1"),
  Buffer.from([0x7f, 2, 0, 0x7b, 1, 0]),
]);
const small = `version https://git-lfs.github.com/spec/v1\noid sha256:${"a".repeat(64)}\nsize 41984\n`;

describe("the picture in a file", () => {
  it.each([
    ["image/png", pngOf(640, 380)],
    ["image/gif", gifOf(640, 380)],
    ["image/jpeg", jpegOf(640, 380)],
    ["image/webp", webp],
  ])("is %s by its first bytes, and comes as it is", (type, file) => {
    const data = file.toString("base64");
    const shown = { type, width: 640, height: 380, bytes: file.length, data };
    expect(pictureIn(file, "boat")).toEqual(shown);
    // A piece of a larger buffer is only that piece.
    const inside = Buffer.concat([Buffer.from("before"), file]).subarray(6);
    const piece = new Uint8Array(inside.buffer, inside.byteOffset, inside.length);
    expect(pictureIn(piece, "boat")).toEqual(shown);
  });

  it.each([
    ["a page", "<!doctype html><script>alert(1)</script>"],
    ["a drawing in text", '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'],
    ["a secret", "SECRET=1\n"],
    ["nothing", ""],
    ["only the first letters of a picture", "\x89PNG\r\n"],
    ["a GIF with nothing in it", gifOf(5, 5, []).toString("latin1")],
    ["more than the small text of Git LFS", `${small}\0 and anything else`],
  ])("is not there in %s, and is damaged where the name says that there is one", (_what, text) => {
    const file = Buffer.from(text, "latin1");
    const none = { width: null, height: null, bytes: file.length };
    expect(pictureIn(file, "a.bin")).toEqual({ noPicture: "notPicture", ...none });
    for (const name of ["a.png", "b/A.JPG", "a.jpeg", "a.gif", "a.webp"]) {
      expect(pictureIn(file, name), name).toEqual({ noPicture: "damaged", ...none });
    }
  });

  it("is too large with very many points, also in a small file", () => {
    expect(pictureIn(pngOf(8000, 5000), "a.png")).toMatchObject({ type: "image/png" });
    const none = { noPicture: "tooLarge", width: 8001, height: 5000, bytes: 33 };
    expect(pictureIn(pngOf(8001, 5000), "a.png")).toEqual(none);
  });

  it.each([
    ["the frame is larger", gifOf(1, 1, [[0, 0, 8000, 8000]])],
    ["the frame lies far out", gifOf(1, 1, [[7000, 7000, 1000, 1000]])],
  ])("is as large as a browser draws it, whatever its head says: %s", (_what, file) => {
    const size = { width: 8000, height: 8000 };
    expect(pictureIn(file, "a.gif")).toEqual({
      noPicture: "tooLarge",
      ...size,
      bytes: file.length,
    });
  });

  it("is no larger than the first frame of a GIF, as a browser cuts the later ones", () => {
    const later = gifOf(9, 9, [
      [0, 0, 9, 9],
      [0, 0, 300, 200],
    ]);
    expect(pictureIn(later, "a.gif")).toMatchObject({ type: "image/gif", width: 9, height: 9 });
  });

  it("does not believe a JPEG that says two sizes", () => {
    expect(pictureIn(twoFacedJpeg(9000, 8), "a.jpg")).toMatchObject({ noPicture: "damaged" });
  });

  it("is in Git LFS when git has only its small text", () => {
    // The size would be that of the small text.
    const none = { noPicture: "inLfs", width: null, height: null, bytes: null };
    expect(pictureIn(Buffer.from(small), "a.png")).toEqual(none);
  });
});
