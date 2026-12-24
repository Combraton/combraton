import * as Schema from "effect/Schema";

import { PathName } from "./run-view.ts";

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

/**
 * Both paths of a piece of work beside each other. `sameUntil` is the last step they share.
 * For every file, `first` and `second` hold that path's patch, or `null` when it left it alone.
 */
export const Comparison = Schema.Struct({
  sameUntil: Schema.NullOr(Schema.String),
  paths: Schema.Tuple([PathSummary, PathSummary]),
  files: Schema.Array(
    Schema.Struct({
      path: Schema.String,
      first: Schema.NullOr(Schema.String),
      second: Schema.NullOr(Schema.String),
    }),
  ),
});
export type Comparison = typeof Comparison.Type;

/** How a merge into the person's folder went. After "clash" and "notProved" nothing was touched. */
export const MergeResult = Schema.Union([
  Schema.Struct({
    result: Schema.Literal("merged"),
    files: Schema.Array(Schema.String),
    /** Where old files are that somebody saved once more in that very moment, or `null`. */
    kept: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({ result: Schema.Literal("clash"), files: Schema.Array(Schema.String) }),
  Schema.Struct({ result: Schema.Literal("notProved"), list: Schema.Array(Schema.String) }),
]);
export type MergeResult = typeof MergeResult.Type;
