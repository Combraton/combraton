// The fixed set of calls behind which an agent runs, so that the part behind it can be replaced.
import type { AgentId } from "@combraton/drawing";
import { NoteKind } from "@combraton/drawing/views";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import type { RunnerError } from "./errors.ts";

/** What an agent gets to do one step. `key` is `run/step/round` and names this work for good. */
export interface StartStep {
  readonly key: string;
  /** A "review" must end with a verdict, so the runner asks the agent for one. */
  readonly kind: "agent" | "review";
  readonly folder: string;
  readonly title: string;
  readonly agent: AgentId;
  readonly model?: string;
  readonly brief: string;
  readonly files: "reads" | "changes";
  /** The chat to go on in, from an earlier round or `branchFrom`. Without it, a new one starts. */
  readonly chatId?: string;
}

/** A started step, and the chat its agent works in. */
export interface StepHandle {
  readonly key: string;
  readonly chatId: string;
}

/** Something an agent wants to be remembered. Memory turns it into an item of its own. */
export const AgentNote = Schema.Struct({
  kind: NoteKind,
  by: Schema.Literals(["person", "agent"]),
  text: Schema.String,
  files: Schema.Array(Schema.String),
});
export type AgentNote = typeof AgentNote.Type;

/** How a step ended. A step without a result is "failed", and `reason` says so in one sentence. */
export const StepEnd = Schema.Struct({
  outcome: Schema.Literals(["done", "failed", "stopped"]),
  /** The line on the finished card, at most 12 plain words. */
  result: Schema.String,
  /** The whole last answer of the agent. */
  said: Schema.String,
  notes: Schema.Array(AgentNote),
  changedFiles: Schema.Array(Schema.String),
  reason: Schema.NullOr(Schema.String),
  /** What a review decided. `null` for a step that is no review, or a review that did not end. */
  verdict: Schema.NullOr(Schema.Literals(["approved", "sendBack"])),
  /** What the review wants changed. The step it goes back to gets this text. */
  mustChange: Schema.NullOr(Schema.String),
  /** US dollars. `null` when the agent does not report it. */
  cost: Schema.NullOr(Schema.Finite),
});
export type StepEnd = typeof StepEnd.Type;

/** The files of a folder and the conversation of a chat, as they were after a step. */
export const SavePoint = Schema.Struct({ chatId: Schema.String, ref: Schema.String });
export type SavePoint = typeof SavePoint.Type;

/** Runs single steps with agents. Every version of it must pass `test/slot-suite.ts`. */
export class StepRunner extends Context.Service<
  StepRunner,
  {
    /** Asking twice with the same key starts the step once and gives the same handle. */
    readonly startStep: (step: StartStep) => Effect.Effect<StepHandle, RunnerError>;
    readonly waitForStep: (step: StepHandle) => Effect.Effect<StepEnd, RunnerError>;
    /** Final: a stopped step ends as "stopped", whatever its agent still says. */
    readonly stopStep: (step: StepHandle) => Effect.Effect<void, RunnerError>;
    /** Also holds files that were never committed, but not ignored ones. */
    readonly savePoint: (step: StepHandle) => Effect.Effect<SavePoint, RunnerError>;
    /**
     * Copies the conversation, and `folder` then holds the files of the point. The folder may be
     * there already. The first folder stays as it is. The copied step counts as ended.
     */
    readonly branchFrom: (
      point: SavePoint,
      folder: string,
    ) => Effect.Effect<StepHandle, RunnerError>;
  }
>()("@combraton/runner/slot/StepRunner") {}
