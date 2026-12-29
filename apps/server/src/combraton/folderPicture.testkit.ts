// Small pictures for the tests. Only as much of each is right as the app reads: its kind and its size.

/** The beginning of a PNG of this size, with `more` bytes after it. */
export const pngOf = (width: number, height: number, more = 0): Buffer => {
  const file = Buffer.alloc(33 + more, 7);
  file.write("\x89PNG\r\n\x1a\n", 0, "latin1");
  file.writeUInt32BE(13, 8);
  file.write("IHDR", 12, "latin1");
  file.writeUInt32BE(width, 16);
  file.writeUInt32BE(height, 20);
  return file;
};

/** Where a frame of a GIF lies, and how large it is: left, top, width, height. */
type Frame = readonly [number, number, number, number];

/** A GIF of this size. Without `frames`, it has one that fills it. */
export const gifOf = (
  width: number,
  height: number,
  frames: readonly Frame[] = [[0, 0, width, height]],
): Buffer => {
  const words = (numbers: readonly number[]) => Buffer.from(new Uint16Array(numbers).buffer);
  // The table of two colours, and before each frame how long it stays.
  const head = [words([width, height]), Buffer.from([0x80, 0, 0, 0, 0, 0, 255, 0, 0])];
  const drawn = frames.flatMap((frame) => [
    Buffer.from([0x21, 0xf9, 4, 0, 10, 0, 0, 0, 0x2c]),
    words(frame),
    Buffer.from([0, 2, 2, 0x4c, 1, 0]),
  ]);
  return Buffer.concat([Buffer.from("GIF89a"), ...head, ...drawn, Buffer.from([0x3b])]);
};

const start = Buffer.from([0xff, 0xd8]);
const headOf = (width: number, height: number) =>
  Buffer.from([
    0xff,
    0xc0,
    0,
    11,
    8,
    height >> 8,
    height & 255,
    width >> 8,
    width & 255,
    1,
    1,
    0,
    0,
  ]);

/** The beginning of a JPEG of this size. */
export const jpegOf = (width: number, height: number): Buffer =>
  Buffer.concat([start, headOf(width, height)]);

/** One that a browser draws in the first size. Who believes that marker 0 has a length finds the second. */
export const twoFacedJpeg = (drawn: number, read: number): Buffer => {
  const real = headOf(drawn, drawn);
  const cover = Buffer.from([0xff, 0, 0, real.length + 2]);
  return Buffer.concat([start, cover, real, headOf(read, read)]);
};
