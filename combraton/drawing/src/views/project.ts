import * as Schema from "effect/Schema";

/** How a run's new folder is made ready: a command, and the ignored files that may be copied. */
export const ProjectSetup = Schema.Struct({
  prepareCommand: Schema.NullOr(Schema.String),
  copyFiles: Schema.Array(Schema.String),
});
export type ProjectSetup = typeof ProjectSetup.Type;

/** What the app knows about a project. `setup` is `null` until the person was asked once. */
export const ProjectView = Schema.Struct({
  projectId: Schema.String,
  /** Why no drawing can run here: the folder is not a git repository, or has no commit yet. */
  problem: Schema.NullOr(Schema.Literals(["notGit", "noCommit"])),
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
