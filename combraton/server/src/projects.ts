import { CallError } from "@combraton/drawing/views";
import type { RunnerError } from "@combraton/runner";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";

import { broken, fromRunner } from "./errors.ts";

/** What kind of place the folder of a project is, for the advice when no run can work in it. */
export interface FolderPlace {
  /** The folder as short as a person writes it: `~/code/shop`. */
  readonly name: string;
  /**
   * "home" is the person's home folder. "aboveProjects" is one like Desktop, where many things lie.
   * "inRepository" lies below the top of a git repository. "bareRepository" and "insideGit" hold what
   * git keeps for itself. "noProject" holds the chats without a project. "own" is any other.
   */
  readonly kind:
    | "own"
    | "home"
    | "aboveProjects"
    | "inRepository"
    | "bareRepository"
    | "insideGit"
    | "noProject";
  /**
   * The person's home folder, or one that holds it, when that is the git repository the folder
   * belongs to. A run would copy all of it.
   */
  readonly repository?: string;
  /** The names of git repositories that lie directly in a folder without git of its own. */
  readonly holds?: readonly string[];
  /** There was too much in the folder, or its drive was too slow, to know whether it holds one. */
  readonly isUnsure?: true;
}

/** The projects of the app, as far as we need them. The app's server provides it. */
export class Projects extends Context.Service<
  Projects,
  {
    /** Where the person's own files are, or `null` when there is no such project. */
    readonly folderOf: (projectId: string) => Effect.Effect<string | null, CallError>;
    /** What kind of place such a folder is. */
    readonly placeOf: (folder: string) => Effect.Effect<FolderPlace, CallError>;
    /** The top of the git repository that such a folder lies in, or `null` when nobody knows one. */
    readonly topOf: (folder: string) => Effect.Effect<string | null>;
  }
>()("@combraton/server/projects") {}

/** What this service fails with when the app cannot read its projects. The cause goes to the log. */
export const projectsUnreadable = broken("The projects could not be read.");

/** What a look at the folder of a project fails with: it is gone, or git does not work here. */
export const folderUnreadable = (error: RunnerError) =>
  error.why === "folderMissing"
    ? Effect.fail(
        new CallError({
          reason: "failed",
          message: `${error.message}.`,
          nextAction: "Put it back, or open another folder.",
          offer: "openFolder",
        }),
      )
    : fromRunner(error);
