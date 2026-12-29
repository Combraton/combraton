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

/** The beginning of a GIF of this size. */
export const gifOf = (width: number, height: number): Buffer => {
  const file = Buffer.from("GIF89a\0\0\0\0\0\0\0", "latin1");
  file.writeUInt16LE(width, 6);
  file.writeUInt16LE(height, 8);
  return file;
};
