import type { CallError } from "@combraton/drawing/views";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";

/** The projects of the app, as far as we need them. The app's server provides it. */
export class Projects extends Context.Service<
  Projects,
  {
    /** Where the person's own files are, or `null` when there is no such project. */
    readonly folderOf: (projectId: string) => Effect.Effect<string | null, CallError>;
  }
>()("@combraton/server/projects") {}
