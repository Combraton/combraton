// Which files a run changed, asked while it works and after it.
import * as Schema from "effect/Schema";

/**
 * Where the files of a run are for the person now. "copy" is the folder of the run itself, "project"
 * their own one after a merge. `folder` is `null` when there is none: not made yet, "removed", or the
 * project is not in the app any more.
 */
export const RunPlace = Schema.Struct({
  kind: Schema.Literals(["copy", "project", "removed"]),
  folder: Schema.NullOr(Schema.String),
});
export type RunPlace = typeof RunPlace.Type;

const aboutFile = {
  /** From the folder of the run on. One outside of it, but in the same repository, begins with "../". */
  path: Schema.String,
  /** The path that it had at the start, when it was moved. */
  movedFrom: Schema.optionalKey(Schema.String),
  how: Schema.Literals(["added", "changed", "removed", "renamed"]),
  /** `null` when nobody can count its lines, as in a picture. */
  added: Schema.NullOr(Schema.Int),
  removed: Schema.NullOr(Schema.Int),
  /** Git has only the small text of Git LFS for it, and nobody counts the lines of that. */
  inLfs: Schema.optionalKey(Schema.Boolean),
};

/** One file that is different from the start of the run. */
export const RunFile = Schema.Struct({
  ...aboutFile,
  /** The steps that changed it, in the order of their work. Empty when nobody can say which. */
  steps: Schema.Array(Schema.String),
  /** Whether a step that works now has written into it in the last seconds. */
  isBeingWritten: Schema.Boolean,
  /** When it was written last. `null` for a file that is gone. */
  changedAt: Schema.NullOr(Schema.String),
});
export type RunFile = typeof RunFile.Type;

/** All files of a run by name, those that are being written first and then the newest. No lines. */
export const RunFiles = Schema.Struct({
  runId: Schema.String,
  place: RunPlace,
  /** Only the first ones when there are very many. `count` and the numbers of lines are of all. */
  files: Schema.Array(RunFile),
  count: Schema.Int,
  added: Schema.Int,
  removed: Schema.Int,
});
export type RunFiles = typeof RunFiles.Type;

/**
 * Why there are no lines: the file is no text, is far too large, has the same text under another name
 * or mode, is kept by Git LFS, is not different (any more), or nobody kept what it was.
 */
export const NoLines = Schema.Literals([
  "notText",
  "tooLarge",
  "sameText",
  "inLfs",
  "notChanged",
  "notKnown",
]);
export type NoLines = typeof NoLines.Type;

/** What changed in one file, by the whole run or in one round of one step. */
export const RunFileLines = Schema.Struct({
  runId: Schema.String,
  place: RunPlace,
  /** `null` for the whole run. */
  stepId: Schema.NullOr(Schema.String),
  round: Schema.NullOr(Schema.Int),
  /** The rounds in which that step changed this file. */
  rounds: Schema.Array(Schema.Int),
  ...aboutFile,
  /** `null` when it is "notChanged" or "notKnown". */
  how: Schema.NullOr(aboutFile.how),
  /** `null` when there are none to show. Then `noLines` says why. */
  patch: Schema.NullOr(Schema.String),
  noLines: Schema.NullOr(NoLines),
  /** Whether `patch` is only the beginning. `added` and `removed` still count all lines. */
  isCut: Schema.Boolean,
  /** The first changed line for an editor. Of one step, it is as that step left the file. */
  firstLine: Schema.NullOr(Schema.Int),
  bytesBefore: Schema.NullOr(Schema.Int),
  bytesNow: Schema.NullOr(Schema.Int),
});
export type RunFileLines = typeof RunFileLines.Type;

/** A picture as it was before a change, or as it is after it. */
export const PictureSide = Schema.Literals(["before", "now"]);
export type PictureSide = typeof PictureSide.Type;

/** The name that it had before the step moved it. Of a whole run, the file itself says that. */
const movedFrom = Schema.optionalKey(Schema.String);

/** A changed picture itself. Its first bytes say what kind it is, never its name. */
export const ShownPicture = Schema.Struct({
  type: Schema.Literals(["image/png", "image/jpeg", "image/gif", "image/webp"]),
  width: Schema.Int,
  height: Schema.Int,
  bytes: Schema.Int,
  /** The whole file in Base64. */
  data: Schema.String,
  movedFrom,
});
export type ShownPicture = typeof ShownPicture.Type;

/**
 * Why there is no picture: the file is none of these kinds, is one by its name only, is too large, is
 * kept by Git LFS, was not there at that moment, is not among the changed files, or nobody kept it. The
 * sizes are `null` where nobody looked.
 */
export const NoPicture = Schema.Struct({
  noPicture: Schema.Literals([
    "notPicture",
    "damaged",
    "tooLarge",
    "inLfs",
    "notThere",
    "notChanged",
    "notKnown",
  ]),
  width: Schema.NullOr(Schema.Int),
  height: Schema.NullOr(Schema.Int),
  bytes: Schema.NullOr(Schema.Int),
  movedFrom,
});
export type NoPicture = typeof NoPicture.Type;

/** One side of a changed picture, or why it cannot be shown. */
export const RunFilePicture = Schema.Union([ShownPicture, NoPicture]);
export type RunFilePicture = typeof RunFilePicture.Type;

/**
 * Where a file is that the person wants to see in a program: among the files of a run, in the folder
 * of a project, or one outside that the result of a run names. A normal chat names those of a project,
 * and counts from the top of the git repository, which can lie above the project.
 */
export const OpenWhere = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("run"), runId: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("project"), projectId: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("told"), runId: Schema.String }),
]);
export type OpenWhere = typeof OpenWhere.Type;
