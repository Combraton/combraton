// What the app must be able to do so that a person sees a file in a program of their computer.
import type { CallError } from "@combraton/drawing/views";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";

/** A file or folder to show. Its `place` was looked at, and is one that a person may see from here. */
export interface ToShow {
  readonly place: string;
  /** The folder that it belongs to, or `null` for a file outside of every folder of ours. */
  readonly folder: string | null;
  /** The program, by the name that the app has for it. */
  readonly editor: string;
  readonly line: number | null;
}

/**
 * Opens programs on the computer of the server. Only one call uses it, which is for a person alone.
 * Nothing here may be offered to an agent.
 */
export class Programs extends Context.Service<
  Programs,
  {
    /** Shows a file in an editor or in the folder it lies in. It never starts the file itself. */
    readonly show: (what: ToShow) => Effect.Effect<void, CallError>;
  }
>()("@combraton/server/programs") {}
