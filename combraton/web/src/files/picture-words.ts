// What the page says of a changed picture. Nobody knows what is on it, so nothing here says so.
import type { NoPicture, PictureSide, RunFilePicture } from "@combraton/drawing/views";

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

/** What two pictures do not tell themselves when they look the same. Empty where they need no word. */
export function alikeWords(
  { before, now }: Readonly<Record<PictureSide, RunFilePicture>>,
  { isMoved }: { readonly isMoved: boolean },
): string {
  if (!("data" in before && "data" in now)) return "";
  if (before.data === now.data) {
    if (isMoved) return "The picture itself is the same.";
    return "Only the rights of this file changed. The picture is the same.";
  }
  // What stands below them counts, and not the exact bytes: nobody sees a difference of ten.
  return pictureSize(before) === pictureSize(now)
    ? "These two pictures are not the same, even where you see no difference."
    : "";
}

/** Why there is no picture to show. Empty where no file was, as before a new one. */
export function noPictureWords(why: NoPicture["noPicture"]): string {
  switch (why) {
    case "notPicture":
      return "Only PNG, JPEG, GIF and WebP pictures are shown here.";
    case "damaged":
      return "This is no PNG, JPEG, GIF or WebP picture, or it is damaged.";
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
