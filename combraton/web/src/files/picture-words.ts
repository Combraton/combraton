// What the page says of a changed picture. Nobody knows what is on it, so nothing here says so.
import type { NoPicture } from "@combraton/drawing/views";

import { sized } from "./file-words.ts";

/** "640 × 380, 41 KB", as far as that is known. */
export const pictureSize = ({
  width,
  height,
  bytes,
}: Pick<NoPicture, "width" | "height" | "bytes">): string =>
  [
    ...(width === null || height === null ? [] : [`${width} × ${height}`]),
    ...(bytes === null ? [] : [sized(bytes)]),
  ].join(", ");

/** Why there is no picture to show. Empty where no file was, as before a new one. */
export function noPictureWords(why: NoPicture["noPicture"]): string {
  switch (why) {
    case "notPicture":
      return "Only PNG, JPEG, GIF and WebP pictures are shown here.";
    case "tooLarge":
      return "This picture is too large to show here.";
    case "inLfs":
      return "This picture is in Git LFS. Git itself has only a small text in its place.";
    case "notThere":
      return "";
    case "notChanged":
      return "This file is not among the changed ones any more.";
    case "notKnown":
      return "Nobody kept this picture.";
  }
}
