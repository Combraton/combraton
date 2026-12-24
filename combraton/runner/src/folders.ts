import type { FileChange } from "@combraton/drawing/views";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";

import type { RunnerError } from "./errors.ts";
import type { SavePoint } from "./slot.ts";

/** What a new run folder is made from. */
export interface NewRunFolder {
  readonly runId: string;
  readonly projectFolder: string;
  /** Ignored files that the person allowed to be copied. No other ignored file ever is. */
  readonly copyFiles: readonly string[];
  readonly prepareCommand: string | null;
  /** `null` starts from the person's files as they are now, also those not committed. */
  readonly from: SavePoint | null;
}

/** A run folder that is ready. `prepareOutput` is `null` when there was no command to prepare it. */
export interface RunFolder {
  readonly folder: string;
  readonly prepareOutput: string | null;
}

/** How a merge went. After a clash nothing in the person's folder was touched. */
export type FolderMerge =
  | { readonly merged: true; readonly files: readonly string[] }
  | { readonly merged: false; readonly clash: readonly string[] };

/** The separate folders that runs work in, so that the person's own folder stays untouched. */
export class RunFolders extends Context.Service<
  RunFolders,
  {
    /** Whether a drawing can run in this project at all. */
    readonly inspect: (
      projectFolder: string,
    ) => Effect.Effect<"ready" | "notGit" | "noCommit", RunnerError>;
    readonly create: (from: NewRunFolder) => Effect.Effect<RunFolder, RunnerError>;
    /** What is different from the start of the run. */
    readonly changes: (folder: string) => Effect.Effect<readonly FileChange[], RunnerError>;
    readonly mergeInto: (merge: {
      readonly folder: string;
      readonly projectFolder: string;
    }) => Effect.Effect<FolderMerge, RunnerError>;
    /** The ignored files a person may want in a run's folder, to ask about them once. */
    readonly ignoredFiles: (projectFolder: string) => Effect.Effect<readonly string[], RunnerError>;
    /** Removes a run's folder for good. Removing one that is gone already is fine. */
    readonly remove: (folder: string) => Effect.Effect<void, RunnerError>;
  }
>()("@combraton/runner/folders/RunFolders") {}
