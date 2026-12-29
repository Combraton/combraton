// A changed picture as git keeps it. Its bytes come out of git by the name of their content and never
// from a path, so nothing outside of the run can be read here, also not through a link.
import { largeFileText } from "@combraton/drawing";
import type { NoPicture, RunFilePicture, ShownPicture } from "@combraton/drawing/views";
import { readImageDimensions } from "@combraton-base/shared/imageDimensions";
import * as Effect from "effect/Effect";

import type { KeptFile } from "./folderDifference.ts";
import { git, type Place } from "./folderGit.ts";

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

const without = (
  noPicture: NoPicture["noPicture"],
  known: Partial<Omit<NoPicture, "noPicture">> = {},
): NoPicture => ({ noPicture, width: null, height: null, bytes: null, ...known });

/** The picture in a file with this content, or why there is none to show. */
export const pictureIn = (content: Uint8Array): RunFilePicture => {
  const file = Buffer.from(content.buffer, content.byteOffset, content.byteLength);
  if (file.indexOf(largeFileText) === 0) return without("inLfs");
  const bytes = file.length;
  const type = types.get(file[0]);
  const size = readImageDimensions(file);
  if (type === undefined || size === null) return without("notPicture", { bytes });
  if (size.width * size.height > MOST_POINTS) return without("tooLarge", { ...size, bytes });
  return { type, ...size, bytes, data: file.toString("base64") };
};

/** The picture in a file that git keeps. `bytes` is its size, and `file` is `null` when none was there. */
export const keptPicture = Effect.fn("combraton.folders.keptPicture")(function* (
  { run, env }: { readonly run: Place; readonly env: NodeJS.ProcessEnv },
  file: KeptFile | null,
  bytes: number | null,
) {
  if (file === null) return without("notThere");
  // Git keeps where a link leads as its content, and a repository in a folder as a name.
  if (!file.mode.startsWith("100")) return without("notPicture");
  // Without a size the content is not here, and git says so below.
  if (bytes !== null && bytes > MOST_BYTES) return without("tooLarge", { bytes });
  const parts: Uint8Array[] = [];
  yield* git({
    cwd: run.top,
    env,
    args: ["cat-file", "blob", file.content],
    trouble: "Git could not read this picture.",
    onBytes: (part) => void parts.push(part),
  });
  return pictureIn(Buffer.concat(parts));
});
