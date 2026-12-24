// Remembers that a merge went through. The app may be ended before it could tell anybody.
// oxlint-disable effecttsgo/node-builtin-import -- the record must be on the disk itself
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import { writeWhole } from "./folderDisk.ts";

const Merged = Schema.Struct({
  /** The name of the files that went into the person's folder. */
  tree: Schema.String,
  /** The folder they went into. Older records do not name it. */
  folder: Schema.optionalKey(Schema.String),
  /** Where old files are that somebody saved while they were taken away. */
  kept: Schema.NullOr(Schema.String),
});
const MergedText = Schema.fromJsonString(Merged);
const encode = Schema.encodeSync(MergedText);
const decode = Schema.decodeUnknownEffect(MergedText);

/** The name of the record, beside the folder of the run. */
export const mergedFile = "merged.json";

/** Remembers the last merge of a run. */
export const writeMerged = (home: string, merged: typeof Merged.Type) =>
  writeWhole(NodePath.join(home, mergedFile), encode(merged));

/** The last merge of a run, if it brought exactly these files into this folder. */
export const readMerged = Effect.fnUntraced(function* (home: string, tree: string, folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const text = fs.readFileString(NodePath.join(home, mergedFile));
  const merged = yield* text.pipe(
    Effect.flatMap(decode),
    Effect.orElseSucceed(() => null),
  );
  if (merged?.tree !== tree) return null;
  return merged.folder === undefined || merged.folder === folder ? merged : null;
});
