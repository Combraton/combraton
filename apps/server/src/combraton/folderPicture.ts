// A changed picture as git keeps it. Its bytes come out of git by the name of their content and never
// from a path, so nothing outside of the run can be read here, also not through a link.
import { lfsSumIn, LONGEST_LFS_TEXT } from "@combraton/drawing";
import type { NoPicture, RunFilePicture, ShownPicture } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";

import { contentOf, isPlain } from "./folderContents.ts";
import type { KeptFile } from "./folderDifference.ts";
import type { Place } from "./folderGit.ts";
import { drawnSize } from "./folderPictureSize.ts";

/** A larger file is not sent to the page. */
const MOST_BYTES = 5 * 1024 * 1024;
/** A small file can be a picture so wide and high that it fills the memory of the page. */
const MOST_POINTS = 40_000_000;

/** The kinds that the page shows, by their first byte. Whoever finds the size reads the next ones. */
const types = new Map<number | undefined, ShownPicture["type"]>([
  [0x89, "image/png"],
  [0xff, "image/jpeg"],
  [0x47, "image/gif"],
  [0x52, "image/webp"],
]);
const isNamedSo = (name: string) => /\.(?:gif|jpe?g|png|webp)$/i.test(name);

const without = (
  noPicture: NoPicture["noPicture"],
  known: Partial<Omit<NoPicture, "noPicture">> = {},
): NoPicture => ({ noPicture, width: null, height: null, bytes: null, ...known });

/** The picture in a file with this content, or why there is none to show. The name only says why. */
export const pictureIn = (content: Uint8Array, name: string): RunFilePicture => {
  const file = Buffer.from(content.buffer, content.byteOffset, content.byteLength);
  // One byte more than such a text can have, so that a longer file is none.
  const isSmallText = lfsSumIn(file.toString("latin1", 0, LONGEST_LFS_TEXT + 1)) !== null;
  if (isSmallText) return without("inLfs");
  const bytes = file.length;
  const type = types.get(file[0]);
  const size = drawnSize(file);
  if (type === undefined || size === null) {
    return without(isNamedSo(name) ? "damaged" : "notPicture", { bytes });
  }
  if (size.width * size.height > MOST_POINTS) return without("tooLarge", { ...size, bytes });
  return { type, ...size, bytes, data: file.toString("base64") };
};

/** A file that git keeps, with the name and the size it had. `file` is `null` when none was there. */
interface Kept {
  readonly file: KeptFile | null;
  readonly name: string;
  readonly bytes: number | null;
}

/** The picture in such a file. */
export const keptPicture = Effect.fn("combraton.folders.keptPicture")(function* (
  { run, env }: { readonly run: Place; readonly env: NodeJS.ProcessEnv },
  { file, name, bytes }: Kept,
) {
  if (file === null) return without("notThere");
  // Git keeps where a link leads as its content, and a repository in a folder as a name.
  if (!isPlain(file)) return without("notPicture");
  // Without a size the content is not here, and git says so below.
  if (bytes !== null && bytes > MOST_BYTES) return without("tooLarge", { bytes });
  const trouble = "Git could not read this picture.";
  return pictureIn(yield* contentOf({ run, env }, file.content, trouble), name);
});
