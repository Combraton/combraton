import { Workflow } from "@combraton/drawing";
import { GivenChange, type RequestAnswer } from "@combraton/drawing/views";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as Stream from "effect/Stream";

import type { RunnerError } from "./errors.ts";
import type { NumberedRunEvent, ProposedBy } from "./run-events.ts";
import { ChatPoint, PersonSaid } from "./slot.ts";

/** A step that a run takes over from a first path or a chat. It does not run, but hands on its result. */
export const ReusedStep = Schema.Struct({
  stepId: Schema.String,
  result: Schema.String,
  said: Schema.String,
  /** The chat it was done in, to open it. `null` for a check and a question. */
  chatId: Schema.NullOr(Schema.String),
  /** It was done in the chat that the work began in, so no agent of a run did it. */
  inChat: Schema.optionalKey(Schema.Boolean),
});
export type ReusedStep = typeof ReusedStep.Type;

/** Words of the person in a run, and the steps that they were said to. */
export const SaidBefore = Schema.Struct({
  ...PersonSaid.fields,
  to: Schema.Array(Schema.String),
  /** The question step of the drawing that they answered. */
  answerOf: Schema.optionalKey(Schema.String),
});
export type SaidBefore = typeof SaidBefore.Type;

/** Everything a run needs. It is saved, so that a run can go on after the server restarted. */
export const RunInput = Schema.Struct({
  runId: Schema.String,
  projectId: Schema.String,
  projectFolder: Schema.String,
  /** The run's own folder, ready to work in. */
  folder: Schema.String,
  goal: Schema.String,
  /** With its blanks filled. */
  workflow: Workflow,
  reused: Schema.Array(ReusedStep),
  /**
   * What a second path knows of the words of the person in the first one, the oldest first. Missing in
   * a first path, and in runs that an older version saved.
   */
  saidBefore: Schema.optionalKey(Schema.Array(SaidBefore)),
  /** The work began in a chat, so files that are not committed can be the work of that chat. */
  beganInChat: Schema.optionalKey(Schema.Boolean),
  /** What the person said when this path began. These steps are told it as an answer to them. */
  note: Schema.NullOr(Schema.Struct({ stepIds: Schema.Array(Schema.String), text: Schema.String })),
  /**
   * What the person changed of what one step is given on this path. Only that step is told it, in each
   * of its rounds. The drawing and the goal of the run stay as they are.
   */
  given: Schema.optionalKey(
    Schema.Struct({ stepId: Schema.String, changes: Schema.Array(GivenChange) }),
  ),
  /** The steps whose agents go on in a copy of an earlier chat. */
  continueChats: Schema.Array(Schema.Struct({ stepId: Schema.String, from: ChatPoint })),
  /** Only for the engine: 2 after the person went on once after the end. Missing until then. */
  part: Schema.optionalKey(Schema.Int),
});
export type RunInput = typeof RunInput.Type;

/** A new drawing for a run that is there already, in the place of the one it has. */
export interface NewPlan {
  /** The run as it was started. With the drawing of now its events read the same, so both will do. */
  readonly input: RunInput;
  /** The whole new drawing, with its blanks filled. */
  readonly workflow: Workflow;
  readonly words: string;
  readonly proposedBy: ProposedBy;
  /** `plan` of the history that the person looked at: which drawing they changed. */
  readonly basedOn: number;
}

/**
 * Runs whole drawings. The server gives orders here and learns everything else from `events`. Only
 * the pause `prepareFailed` it makes itself, because the folder is made before the run starts.
 */
export class DrawingRuns extends Context.Service<
  DrawingRuns,
  {
    /** The same runId starts once. After a restart, the same call goes on where the run was. */
    readonly start: (input: RunInput) => Effect.Effect<void, RunnerError>;
    readonly answer: (to: {
      readonly runId: string;
      readonly requestId: string;
      readonly answer: RequestAnswer;
    }) => Effect.Effect<void, RunnerError>;
    /** The command that was allowed for the run in this request is asked again from now on. */
    readonly takeBackPermission: (to: {
      readonly runId: string;
      readonly requestId: string;
    }) => Effect.Effect<void, RunnerError>;
    readonly stopStep: (step: {
      readonly runId: string;
      readonly stepId: string;
    }) => Effect.Effect<void, RunnerError>;
    /** Goes on after a pause. `redo` runs the step it paused at again, with the note. */
    readonly continueRun: (how: {
      readonly runId: string;
      readonly redo: boolean;
      readonly note: string;
    }) => Effect.Effect<void, RunnerError>;
    /**
     * Changes what has not begun yet, or goes on after "finished". It is refused as a whole, and
     * then nothing is saved: after "ended", when a step that has begun would change, when the
     * drawing cannot run, and when the drawing changed since the person looked.
     */
    readonly changePlan: (how: NewPlan) => Effect.Effect<void, RunnerError>;
    /** Also when it fails, as without its log, it stops the agents that this process waits for. */
    readonly endRun: (runId: string) => Effect.Effect<void, RunnerError>;
    /** All events from the start, then each new one. It ends when the newest one is an end. */
    readonly events: (runId: string) => Stream.Stream<NumberedRunEvent, RunnerError>;
  }
>()("@combraton/runner/runs/DrawingRuns") {}
