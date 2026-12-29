// How large a browser draws a picture. Its head can say less, and then a small file would fill the
// memory of the page. A browser refuses a PNG and a WebP whose parts do not agree, so their heads count.
import { type ImageDimensions, readImageDimensions } from "@combraton-base/shared/imageDimensions";

const at = (file: Buffer, offset: number) => file[offset] ?? 0;
/** A number of two bytes, the lower one first. */
const wordAt = (file: Buffer, offset: number) => at(file, offset) + 256 * at(file, offset + 1);
/** How many bytes a table of colours takes, by the byte that tells of it. */
const tableIn = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);

/** The size of a GIF, with room for the farthest frame. `null` when it has no frame. */
const gifSize = (file: Buffer, { width, height }: ImageDimensions): ImageDimensions | null => {
  let offset = 13 + tableIn(at(file, 10));
  let [right, bottom, hasFrame] = [width, height, false];
  while (offset < file.length) {
    if (at(file, offset) === 0x2c) {
      right = Math.max(right, wordAt(file, offset + 1) + wordAt(file, offset + 5));
      bottom = Math.max(bottom, wordAt(file, offset + 3) + wordAt(file, offset + 7));
      hasFrame = true;
      offset += 11 + tableIn(at(file, offset + 9));
    } else if (at(file, offset) === 0x21) offset += 2;
    else break;
    // Its content comes in pieces. Each says how long it is, and one without a length is the last.
    while (at(file, offset) !== 0) offset += 1 + at(file, offset);
    offset += 1;
  }
  return hasFrame ? { width: right, height: bottom } : null;
};

/**
 * Whether marker 0 stands before the size of a JPEG. It is none: a browser reads on right behind it,
 * and who takes it for one with a length jumps over the size that the browser finds.
 */
const isTwoFaced = (file: Buffer) => {
  let offset = 2;
  while (at(file, offset) === 0xff) {
    const marker = at(file, offset + 1);
    if (marker === 0) return true;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return false;
    const isAlone = marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);
    if (marker === 0xff) offset += 1;
    else offset += 2 + (isAlone ? 0 : at(file, offset + 2) * 256 + at(file, offset + 3));
  }
  return false;
};

/** How wide and high this picture is drawn, or `null` when nobody can say. */
export const drawnSize = (file: Buffer): ImageDimensions | null => {
  const size = readImageDimensions(file);
  if (size === null) return null;
  if (file[0] === 0x47) return gifSize(file, size);
  return file[0] === 0xff && isTwoFaced(file) ? null : size;
};
