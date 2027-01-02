// The fixed set of calls behind which an agent runs, so that the part behind it can be replaced.
import type { AgentId } from "@combraton/drawing";
import { NoteKind, type OfferedAnswer, Trouble, type WorksWith } from "@combraton/drawing/views";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as Stream from "effect/Stream";

import type { RunnerError } from "./errors.ts";

/** What an agent gets to do one step. `key` is `run/step/round` and names this work for good. */
export interface StartStep {
  readonly key: string;
  /** Every chat belongs to a project of the app. */
  readonly projectId: string;
  /** A "review" must end with a verdict, so the runner asks the agent for one. */
  readonly kind: "agent" | "review";
  readonly folder: string;
  readonly title: string;
  readonly agent: AgentId;
  readonly model?: string;
  /** Only when the person chose one for this step. */
  readonly effort?: string;
  readonly brief: string;
  readonly files: "reads" | "changes";
  /**
   * The chat to go on in, from an earlier round or `branchFrom`. Without it, a new one starts. When
   * it was deleted, the step does not start: "notFound".
   */
  readonly chatId?: string;
}

/** A started step, and the chat its agent works in. */
export interface StepHandle {
  readonly key: string;
  readonly chatId: string;
  /** What its agent was started with, when that is known. */
  readonly worksWith?: WorksWith;
}

/** Something an agent wants to be remembered. Memory turns it into an item of its own. */
export const AgentNote = Schema.Struct({
  kind: NoteKind,
  by: Schema.Literals(["person", "agent"]),
  text: Schema.String,
  files: Schema.Array(Schema.String),
  /** What the agent says the person wrote, word for word. Nobody has checked it here. */
  quote: Schema.optionalKey(Schema.String),
});
export type AgentNote = typeof AgentNote.Type;

/** Words of the person. */
export const PersonSaid = Schema.Struct({
  text: Schema.String,
  /** The question that they answer. It is by an agent or from the drawing, never by the person. */
  asked: Schema.optionalKey(Schema.String),
});
export type PersonSaid = typeof PersonSaid.Type;

/** A file outside the folder of the run, as an agent told it. Nobody has looked whether it is there. */
export const ToldFile = Schema.Struct({ path: Schema.String, what: Schema.String });
export type ToldFile = typeof ToldFile.Type;

/**
 * How a step ended. A step without a result is "failed", and so is one whose agent crashed. `why`
 * says it for code and `reason` in one sentence. Both are `null` for a step that is done.
 */
export const StepEnd = Schema.Struct({
  outcome: Schema.Literals(["done", "failed", "stopped"]),
  /** The line on the finished card, at most 12 plain words. */
  result: Schema.String,
  /** The whole last answer of the agent. */
  said: Schema.String,
  notes: Schema.Array(AgentNote),
  changedFiles: Schema.Array(Schema.String),
  why: Schema.NullOr(Trouble),
  reason: Schema.NullOr(Schema.String),
  /** What a review decided. `null` for a step that is no review, or a review that did not end. */
  verdict: Schema.NullOr(Schema.Literals(["approved", "sendBack"])),
  /** What the review wants changed. The step it goes back to gets this text. */
  mustChange: Schema.NullOr(Schema.String),
  /** US dollars. `null` when the agent does not report it. */
  cost: Schema.NullOr(Schema.Finite),
  /**
   * What the person wrote in the chat of the step while its agent worked, the oldest first. It counts
   * more than the goal, so nothing that an agent or the app wrote may be in it.
   */
  personSaid: Schema.optionalKey(Schema.Array(PersonSaid)),
  /** The model that it says it worked with, when that is another than the one it was asked for. */
  workedWith: Schema.optionalKey(Schema.String),
  /** What the agent could not look at or check, one plain sentence each. */
  notChecked: Schema.optionalKey(Schema.Array(Schema.String)),
  /** Files that it says it made or changed outside the folder of the run. */
  made: Schema.optionalKey(Schema.Array(ToldFile)),
  /** How many more it named than `made` keeps. */
  madeLeftOut: Schema.optionalKey(Schema.Int),
});
export type StepEnd = typeof StepEnd.Type;

/**
 * A place in the conversation of a chat, such as the end of a step. The files of that moment are a
 * `FilePoint`, and only `RunFolders` saves one.
 */
export const ChatPoint = Schema.Struct({
  chatId: Schema.String,
  /** The last turn before this place, in the runner's own words. Without it, all that has ended. */
  turn: Schema.optionalKey(Schema.String),
});
export type ChatPoint = typeof ChatPoint.Type;

/** The whole of a command that an agent wants to run, word for word, and the folder it runs in. */
export const WholeCommand = Schema.Struct({
  command: Schema.String,
  folder: Schema.String,
  /** Whether the agent said why. Then it mostly wants to leave the place where it may work freely. */
  hasReason: Schema.Boolean,
});
export type WholeCommand = typeof WholeCommand.Type;

/** Something an agent waits for while it works. */
export type AgentRequest =
  | {
      readonly kind: "permission";
      readonly requestId: string;
      readonly title: string;
      /** The command, file or tool itself, and never the agent's own reason. May be empty. */
      readonly detail: string;
      /**
       * Only for a command that is known as a whole, and of which `detail` shows all. Without it, the
       * person can allow this once, but not for the whole run.
       */
      readonly wholeCommand?: WholeCommand;
      /** What it wants beyond `detail`, each as "read /etc". */
      readonly mayAlso?: readonly string[];
    }
  /** A question in words. The person can always answer it in the agent's chat. */
  | {
      readonly kind: "question";
      readonly requestId: string;
      readonly title: string;
      /** Only when one of them is all that the agent asks for. Then `answerQuestion` takes it too. */
      readonly answers?: readonly OfferedAnswer[];
      /** Whether the agent takes other words than these answers. */
      readonly canSay?: boolean;
    }
  /**
   * It was answered elsewhere, ran out or was withdrawn. Not sent after `answerRequest` and
   * `answerQuestion`. `answer` is what the person said in the chat, when that is known.
   */
  | { readonly kind: "gone"; readonly requestId: string; readonly answer?: string };

/** Runs single steps with agents. Every version of it must pass `test/slot-suite.ts`. */
export class StepRunner extends Context.Service<
  StepRunner,
  {
    /** Asking twice with the same key starts the step once and gives the same handle. */
    readonly startStep: (step: StartStep) => Effect.Effect<StepHandle, RunnerError>;
    /** An agent that crashed is a `StepEnd` with `why: "crashed"`, never an error. */
    readonly waitForStep: (step: StepHandle) => Effect.Effect<StepEnd, RunnerError>;
    /** The open requests of a step, then each new one. It ends with the step, and so do they. */
    readonly requests: (step: StepHandle) => Stream.Stream<AgentRequest, RunnerError>;
    /** Answers a permission. A second answer fails with "notNow". */
    readonly answerRequest: (to: {
      readonly step: StepHandle;
      readonly requestId: string;
      readonly allowed: boolean;
    }) => Effect.Effect<void, RunnerError>;
    /**
     * Answers a question that has `answers`, with the words of one of them exactly as the agent gave
     * them, or with other words. It counts as said in the chat, so `personSaid` holds it at the end. A
     * second answer fails with "notNow".
     */
    readonly answerQuestion: (to: {
      readonly step: StepHandle;
      readonly requestId: string;
      readonly answer: string;
    }) => Effect.Effect<void, RunnerError>;
    /** Final: a stopped step ends as "stopped", whatever its agent still says. */
    readonly stopStep: (step: StepHandle) => Effect.Effect<void, RunnerError>;
    /**
     * The place that the conversation of a chat has reached. A later round in the same chat does not
     * move it. It takes any chat, also one that was no step.
     */
    readonly savePoint: (chat: {
      readonly chatId: string;
    }) => Effect.Effect<ChatPoint, RunnerError>;
    /**
     * Copies only the conversation, and the copy works in `folder` from then on. It never touches a
     * file there: only `RunFolders` does. The folder must be there. The copied step counts as ended.
     * `key` names the copy: asking twice makes it once, and finishes one that was cut off.
     */
    readonly branchFrom: (
      point: ChatPoint,
      folder: string,
      key: string,
    ) => Effect.Effect<StepHandle, RunnerError>;
  }
>()("@combraton/runner/slot/StepRunner") {}
