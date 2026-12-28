import * as Schema from "effect/Schema";

import { PathName } from "./run-view.ts";

/** How a run's new folder is made ready: a command, and the ignored files that may be copied. */
export const ProjectSetup = Schema.Struct({
  prepareCommand: Schema.NullOr(Schema.String),
  copyFiles: Schema.Array(Schema.String),
});
export type ProjectSetup = typeof ProjectSetup.Type;

/**
 * What removing the folder of a run would do. "merged": its changes are in the person's folder.
 * "nothing": it changed no file. "changes": they are nowhere else. "changedSince": it was merged, and
 * its files are others now. "unknown": nobody can tell. "rest": an earlier try left a part of it.
 */
export const FolderHolds = Schema.Literals([
  "merged",
  "nothing",
  "changes",
  "changedSince",
  "unknown",
  "rest",
]);
export type FolderHolds = typeof FolderHolds.Type;

/** A piece of work that is over, with the folders that its runs still have on the disk. */
export const OldFolders = Schema.Struct({
  workId: Schema.String,
  title: Schema.String,
  endedAt: Schema.String,
  folders: Schema.Array(
    Schema.Struct({
      runId: Schema.String,
      path: PathName,
      holds: FolderHolds,
      /** The name of the files in it, to say with the click which ones the person saw. */
      state: Schema.String,
      /** What removing it gives back, or `null` when counting took too long. */
      bytes: Schema.NullOr(Schema.Finite),
    }),
  ),
});
export type OldFolders = typeof OldFolders.Type;

/** What the app knows about a project. `setup` is `null` until the person was asked once. */
export const ProjectView = Schema.Struct({
  projectId: Schema.String,
  /** Why no drawing can run here: the folder is not a git repository, or has no commit yet. */
  problem: Schema.NullOr(Schema.Literals(["notGit", "noCommit"])),
  /** Why no drawing can run here in the app's words, and what helps. Without it one can. */
  refusal: Schema.optionalKey(
    Schema.Struct({
      message: Schema.String,
      nextAction: Schema.String,
      offer: Schema.optionalKey(Schema.Literal("openFolder")),
    }),
  ),
  setup: Schema.NullOr(ProjectSetup),
  suggestion: Schema.Struct({
    prepareCommand: Schema.NullOr(Schema.String),
    ignoredFiles: Schema.Array(Schema.String),
  }),
  /** The person's own text for every agent that draws in this project. */
  drawingRules: Schema.String,
});
export type ProjectView = typeof ProjectView.Type;

/** What is different after an edit by hand, in one plain sentence. */
export const Change = Schema.Struct({ sentence: Schema.String });
export type Change = typeof Change.Type;
