import * as Schema from "effect/Schema";

import { PathName } from "./run-view.ts";
import { FileChange } from "./step-details.ts";

/** One of two paths in short, so that a person can choose between them. */
export const PathSummary = Schema.Struct({
  runId: Schema.String,
  path: PathName,
  approach: Schema.String,
  checksPassed: Schema.Int,
  checksFailed: Schema.Int,
  reviewRounds: Schema.Int,
  wentWrong: Schema.Array(Schema.String),
  filesChanged: Schema.Int,
  milliseconds: Schema.Finite,
  cost: Schema.NullOr(Schema.Finite),
  notProved: Schema.Array(Schema.String),
});
export type PathSummary = typeof PathSummary.Type;

// What one path did to a file. A file that is not text, or that is too large, has no patch.
const InOnePath = Schema.Struct({ how: FileChange.fields.how, patch: FileChange.fields.patch });

/**
 * Both paths of a piece of work beside each other. `sameUntil` is the last step they share.
 * For every file, `first` and `second` say what that path did to it, or `null` when it left it alone.
 */
export const Comparison = Schema.Struct({
  sameUntil: Schema.NullOr(Schema.String),
  paths: Schema.Tuple([PathSummary, PathSummary]),
  files: Schema.Array(
    Schema.Struct({
      path: Schema.String,
      first: Schema.NullOr(InOnePath),
      second: Schema.NullOr(InOnePath),
    }),
  ),
});
export type Comparison = typeof Comparison.Type;

/**
 * What a merge would do to the person's folder now, and what is not proved. `state` is the name of
 * exactly this: with one other letter in one file, or one more thing not proved, it is another one.
 */
export const ToMerge = Schema.Struct({
  state: Schema.String,
  files: Schema.Array(FileChange),
  notProved: Schema.Array(Schema.String),
});
export type ToMerge = typeof ToMerge.Type;

/**
 * How a merge into the person's folder went. "clash" names the files that also changed there.
 * "notSeen" means that a merge would do something else by now than what the person saw. After both,
 * nothing was touched.
 */
export const MergeResult = Schema.Union([
  Schema.Struct({
    result: Schema.Literal("merged"),
    files: Schema.Array(Schema.String),
    /** Where old files are that somebody saved once more in that very moment, or `null`. */
    kept: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({ result: Schema.Literal("clash"), files: Schema.Array(Schema.String) }),
  Schema.Struct({ result: Schema.Literal("notSeen") }),
]);
export type MergeResult = typeof MergeResult.Type;
