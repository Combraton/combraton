import type { FileChange, PictureSide, RunFilePicture } from "@combraton/drawing/views";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import type { RunnerError } from "./errors.ts";

/**
 * The files of a folder as they once were. `folder` is the one they were in, `ref` the moment. In the
 * folder of a run only `save` makes a point. One that a chat of the app made there is refused.
 */
export const FilePoint = Schema.Struct({ folder: Schema.String, ref: Schema.String });
export type FilePoint = typeof FilePoint.Type;

/** What a new run folder is made from. */
export interface NewRunFolder {
  readonly runId: string;
  readonly projectFolder: string;
  /** Ignored files that the person allowed to be copied. No other ignored file ever is. */
  readonly copyFiles: readonly string[];
  readonly prepareCommand: string | null;
  /**
   * `null` starts from the person's files as they are now, also those not committed. With a point,
   * the new folder keeps the start of the run it comes from, so changes and merge count from there.
   */
  readonly from: FilePoint | null;
}

/** A run folder that is ready. `prepareOutput` is `null` when there was no command to prepare it. */
export interface RunFolder {
  readonly folder: string;
  readonly prepareOutput: string | null;
}

/** What a run changed. `state` is the name of exactly these files. */
export interface FolderChanges {
  readonly state: string;
  readonly files: readonly FileChange[];
  /**
   * Whether its repository can hold work that `files` do not show: a stash, commits that were left
   * again, or a worktree. It is only there when it is `true`, also when nobody could tell.
   */
  readonly holdsMore?: true;
  /** Git submodules in which the run changed something. None of that is in `files` or in a merge. */
  readonly submodulesChanged?: readonly string[];
}

/** What became of the files since a point. `before` and `after` are names as `state` is one. */
export interface FilesSince {
  readonly before: string;
  readonly after: string;
  /** The files that were there and are different now, or gone. */
  readonly changed: readonly string[];
  readonly added: readonly string[];
}

/** One moment of the files of a run. A `state` is the name that another answer gave them. */
export type Moment = "start" | "now" | FilePoint | { readonly state: string };

/** Two moments in the folder of a run. */
export interface Between {
  readonly folder: string;
  readonly from: Moment;
  readonly to: Moment;
}

/** How one file differs between two moments. Its lines are not in here, only how many there are. */
export interface FileDifference {
  readonly path: string;
  /** The path that it had before, when it was only moved. */
  readonly movedFrom?: string;
  readonly how: "added" | "changed" | "removed" | "renamed";
  /** `null` when nobody can count the lines, as in a picture. */
  readonly added: number | null;
  readonly removed: number | null;
  /** Git has only the small text of Git LFS for it, on each side that is there. */
  readonly inLfs?: boolean;
}

/** The lines of one file that differ between two moments. */
export interface FileLines extends FileDifference {
  /** `null` when there are no lines to show. Then `noLines` says why. */
  readonly patch: string | null;
  /** Of a file with the same text, only its name or mode is different, or it is empty. */
  readonly noLines: "notText" | "tooLarge" | "sameText" | "inLfs" | null;
  /** Whether the patch is only the beginning of a very long one. */
  readonly isCut: boolean;
  readonly bytesBefore: number | null;
  readonly bytesNow: number | null;
}

/** One side of a changed picture, by the path that the file has at the second moment. */
export interface PictureAsked extends Between {
  readonly path: string;
  readonly side: PictureSide;
}

/** How a merge went. When it is not merged, nothing in the person's folder was touched. */
export type FolderMerge =
  | {
      readonly merged: true;
      readonly files: readonly string[];
      /** Where old files are that somebody saved once more in that very moment, or `null`. */
      readonly kept: string | null;
    }
  | { readonly merged: false; readonly why: "clash"; readonly clash: readonly string[] }
  /** The files of the run are others than the person saw. They must look again. */
  | { readonly merged: false; readonly why: "notSeen" };

/** What a merge would do that no list of files shows. */
export interface MergeRisks {
  /** Files that lose lines the person had at the start of the run and had not committed. */
  readonly linesLost: readonly string[];
  /** Files the person had at the start and never committed, and that are gone. */
  readonly filesLost: readonly string[];
  /** Whether files that the run did not change are others now than at its start. */
  readonly hasMovedOn: boolean;
  /** Git submodules in which the run changed something. Nothing of that is in a merge. */
  readonly submodulesChanged?: readonly string[];
}

/** The separate folders that runs work in, so that the person's own folder stays untouched. */
export class RunFolders extends Context.Service<
  RunFolders,
  {
    /** Whether a drawing can run in this project at all. */
    readonly inspect: (
      projectFolder: string,
    ) => Effect.Effect<"ready" | "notGit" | "noCommit", RunnerError>;
    /** When the command that prepares it fails, the error has `prepareFailed` and its output. */
    readonly create: (from: NewRunFolder) => Effect.Effect<RunFolder, RunnerError>;
    /** Remembers the files as they are now, also those never committed, but not ignored ones. */
    readonly save: (folder: string) => Effect.Effect<FilePoint, RunnerError>;
    /** Makes the files of a folder what they were, and gives those it had to put back. */
    readonly restore: (how: {
      readonly folder: string;
      readonly to: FilePoint;
    }) => Effect.Effect<readonly string[], RunnerError>;
    /** What is different from the start of the run. */
    readonly changes: (folder: string) => Effect.Effect<FolderChanges, RunnerError>;
    /** What the person had changed or added and not committed when the run began, by name only. */
    readonly personsFiles: (folder: string) => Effect.Effect<readonly string[], RunnerError>;
    /** The git submodules whose files are only copies here. Missing means that there are none. */
    readonly submodules?: (folder: string) => Effect.Effect<readonly string[], RunnerError>;
    /** What is different from a point of this run, by name only. */
    readonly since: (what: {
      readonly folder: string;
      readonly from: FilePoint;
    }) => Effect.Effect<FilesSince, RunnerError>;
    /** How the files differ between two moments, without their lines. An agent may be writing. */
    readonly compare: (between: Between) => Effect.Effect<
      {
        /** The name of the files at the second moment. */
        readonly state: string;
        readonly files: readonly FileDifference[];
      },
      RunnerError
    >;
    /** The lines of one file, by its path at the second moment. `null` when it is not different. */
    readonly linesOf: (
      file: Between & { readonly path: string },
    ) => Effect.Effect<FileLines | null, RunnerError>;
    /** That picture, or why there is none. `null` when the file is not different. */
    readonly pictureOf: (asked: PictureAsked) => Effect.Effect<RunFilePicture | null, RunnerError>;
    /** The patches of all files between two moments. A moved file is removed and added in them. */
    readonly patchesBetween: (
      between: Between,
    ) => Effect.Effect<readonly FileChange[], RunnerError>;
    /** What a merge would do that no list of files shows, for a warning before it. */
    readonly mergeRisks: (merge: {
      readonly folder: string;
      readonly projectFolder: string;
    }) => Effect.Effect<MergeRisks, RunnerError>;
    /** Brings exactly the changes that the person saw into their folder, and nothing else. */
    readonly mergeInto: (merge: {
      readonly folder: string;
      readonly projectFolder: string;
      /** The `state` of the changes that the person saw. */
      readonly seen: string;
    }) => Effect.Effect<FolderMerge, RunnerError>;
    /** Whether files of this run may be in the person's folder. A merge that began can leave some there. */
    readonly mayBeMerged: (folder: string) => Effect.Effect<boolean, RunnerError>;
    /** The ignored files a person may want in a run's folder, to ask about them once. */
    readonly ignoredFiles: (projectFolder: string) => Effect.Effect<readonly string[], RunnerError>;
    /** Removes a run's folder for good. Removing one that is gone already is fine. */
    readonly remove: (folder: string) => Effect.Effect<void, RunnerError>;
  }
>()("@combraton/runner/folders/RunFolders") {}
