import * as Schema from "effect/Schema";

import { Answer, Workflow } from "../workflow.ts";
import { GivenChange } from "./given.ts";

/** Where a step is. "needsYou" also covers an agent that asks for a permission in its chat. */
export const StepState = Schema.Literals([
  "waiting",
  "working",
  "needsYou",
  "done",
  "failed",
  "stopped",
]);
export type StepState = typeof StepState.Type;

/** What the agent of a step was really started with, which can be less than its drawing asks for. */
export const WorksWith = Schema.Struct({
  /** Missing while its program chooses the model itself. */
  model: Schema.optionalKey(Schema.String),
  /** How hard it thinks. Missing when nobody chose that, or when the model does not offer it. */
  effort: Schema.optionalKey(Schema.String),
  /** It answers faster, for a higher price. */
  fast: Schema.optionalKey(Schema.Boolean),
  /** Its program may start many agents at once for it, which can cost many times more. */
  ultracode: Schema.optionalKey(Schema.Boolean),
});
export type WorksWith = typeof WorksWith.Type;

/** What a card shows of its step. `line` is the one line in words, on a finished step its result. */
export const StepView = Schema.Struct({
  stepId: Schema.String,
  state: StepState,
  line: Schema.String,
  /** How often this step was started in this run, also by the person's "Redo". */
  round: Schema.Int,
  chatId: Schema.NullOr(Schema.String),
  startedAt: Schema.NullOr(Schema.String),
  endedAt: Schema.NullOr(Schema.String),
  /** Only a command that passed sets this. It is the only thing the app shows in green. */
  proved: Schema.Boolean,
  /** Something the person should know although the step went on, in one sentence. */
  warning: Schema.NullOr(Schema.String),
  /** US dollars, or `null` when the agent does not report it. */
  cost: Schema.NullOr(Schema.Finite),
  /** Its result was taken over from the first path, so it did not run here. */
  reused: Schema.Boolean,
  /** When it ended on the first path. Only on a step that was taken over from there. */
  endedOnFirstPath: Schema.optionalKey(Schema.String),
  /** What its agent does at this moment, such as "Editing messages.tsx". Never saved. */
  doing: Schema.optionalKey(Schema.String),
  /** How many files it changed in this round, once it ended or asks something. Missing: none, or not known. */
  changedFiles: Schema.optionalKey(Schema.Int),
  /** What its agent did not look at or check, in its own words. Missing: nothing, or nobody asked it. */
  notChecked: Schema.optionalKey(Schema.Array(Schema.String)),
  /** Missing before its agent has started, and on a run from before the app kept it. */
  worksWith: Schema.optionalKey(WorksWith),
  /**
   * How long its agent worked in all rounds and tries of this run, and since when it works now. To wait
   * for the person is no work. Missing before it began, and on a run that ended before the app added it up.
   * `atLeast` says that it worked longer and nobody knows how long, as when the app was closed meanwhile.
   */
  worked: Schema.optionalKey(
    Schema.Struct({
      milliseconds: Schema.Finite,
      since: Schema.NullOr(Schema.String),
      atLeast: Schema.optionalKey(Schema.Boolean),
    }),
  ),
});
export type StepView = typeof StepView.Type;

/**
 * The line of an agent at work that has nothing to tell yet, in its first round and in a later one.
 * A screen that shows the state in words can leave it out.
 */
export const plainWorkingLines = {
  agent: ["Working", "Working again"],
  review: ["Reading the work", "Reading the work again"],
} as const;

/** A folder from the folder of the run on. "." is that folder, and one outside of it has its whole path. */
export const ShortFolder = Schema.String;

/** An answer that an agent offers to its own question, word for word. */
export const OfferedAnswer = Schema.Struct({
  say: Schema.String,
  /** What the agent says about it, when that is more than `say`. */
  about: Schema.optionalKey(Schema.String),
});
export type OfferedAnswer = typeof OfferedAnswer.Type;

/** Something that waits for the person: a question of the drawing, or an agent that asks. */
export const OpenRequest = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("question"),
    requestId: Schema.String,
    stepId: Schema.String,
    title: Schema.String,
    answers: Schema.Array(Answer),
    canSendBack: Schema.Boolean,
    /** Whether the person can say something else. Missing where no step comes after the question. */
    canSay: Schema.optionalKey(Schema.Boolean),
  }),
  Schema.Struct({
    kind: Schema.Literal("permission"),
    requestId: Schema.String,
    stepId: Schema.String,
    chatId: Schema.String,
    title: Schema.String,
    /** What it wants to run, open or use. */
    detail: Schema.String,
    /** Where the command of `detail` runs. Missing when only the words of `detail` may say it. */
    folder: Schema.optionalKey(ShortFolder),
    /** What it wants beyond `detail`, each as "read /etc". The person must see it before a yes. */
    mayAlso: Schema.optionalKey(Schema.Array(Schema.String)),
    /** Only when `detail` is known to be all of it. Then the person can allow it for the run too. */
    canAllowForRun: Schema.optionalKey(Schema.Boolean),
  }),
  /** An agent's question in words. Without `answers` it is answered in that chat, and only there. */
  Schema.Struct({
    kind: Schema.Literal("agentQuestion"),
    requestId: Schema.String,
    stepId: Schema.String,
    chatId: Schema.String,
    title: Schema.String,
    /** Only when it is a single question of which the person picks one answer. */
    answers: Schema.optionalKey(Schema.Array(OfferedAnswer)),
    /** Whether the agent takes other words than these answers too. */
    canSay: Schema.optionalKey(Schema.Boolean),
  }),
]);
export type OpenRequest = typeof OpenRequest.Type;

/**
 * Why a run stopped before its end. Each reason has its own message and next action. "runEnded" is a
 * step that the end of its run stopped, which may be the end by a schedule and not by the person.
 */
export const Trouble = Schema.Literals([
  "youStopped",
  "runEnded",
  "agentFailed",
  "noResult",
  "checkFailed",
  "loopLimit",
  "signedOut",
  "limitReached",
  "crashed",
  "restarted",
  "folderMissing",
  "prepareFailed",
]);
export type Trouble = typeof Trouble.Type;

/** A run that waits for the person to decide how to go on. `text` is one sentence for them. */
export const Pause = Schema.Struct({
  stepId: Schema.NullOr(Schema.String),
  why: Trouble,
  text: Schema.String,
  /** The step did not start, because it would be told more than the app can send. */
  isTooLong: Schema.optionalKey(Schema.Literal(true)),
  /** What the failed command printed. `null` when no command was the problem. */
  output: Schema.NullOr(Schema.String),
  /** How that command ended. `null` when none did. 127 means that it could not be found. */
  exitCode: Schema.NullOr(Schema.Int),
  /**
   * When a loop has used its rounds: what the review asks for, and what the agent it went back to said
   * last. The two can disagree, and then only the person can decide.
   */
  sides: Schema.optionalKey(
    Schema.Array(Schema.Struct({ title: Schema.String, text: Schema.String })),
  ),
  actions: Schema.Array(Schema.Literals(["continue", "redo", "end"])),
});
export type Pause = typeof Pause.Type;

/** Where a run is. "done" means the drawing reached its end, "ended" that it was given up. */
export const RunState = Schema.Literals(["running", "needsYou", "paused", "done", "ended"]);
export type RunState = typeof RunState.Type;

/** The first is the path a piece of work starts with, the second the one tried beside it. */
export const PathName = Schema.Literals(["first", "second"]);
export type PathName = typeof PathName.Type;

/** "branch" keeps the step and runs what follows again. "redo" runs the step itself again too. */
export const BranchKind = Schema.Literals(["branch", "redo"]);
export type BranchKind = typeof BranchKind.Type;

/** A step that a second path can go back to the end of, and the steps whose results it then keeps. */
export const BranchPlace = Schema.Struct({
  stepId: Schema.String,
  kept: Schema.Array(Schema.String),
});
export type BranchPlace = typeof BranchPlace.Type;

/** From which run and step a second path started, and the person's note for it. */
export const BranchedFrom = Schema.Struct({
  runId: Schema.String,
  stepId: Schema.String,
  kind: BranchKind,
  note: Schema.String,
  /** What the person changed of what the step is given. Only a "redo" can have it. */
  changes: Schema.optionalKey(Schema.Array(GivenChange)),
});
export type BranchedFrom = typeof BranchedFrom.Type;

/** The step of an older run that a new run began from. `number` is that of the older run in the list. */
export const BegunFrom = Schema.Struct({
  runId: Schema.String,
  number: Schema.Int,
  stepId: Schema.String,
});
export type BegunFrom = typeof BegunFrom.Type;

/**
 * Where a loop is, for the words at its arrow: "Round 2 of 3". `rounds` is the loop's `max` + 1.
 * After a "Redo" by the person, `round` starts at 1 again.
 */
export const LoopView = Schema.Struct({
  from: Schema.String,
  backTo: Schema.String,
  round: Schema.Int,
  rounds: Schema.Int,
});
export type LoopView = typeof LoopView.Type;

/** A command that the person allowed for the rest of the run, in the request with this id. */
export const AllowedForRun = Schema.Struct({
  requestId: Schema.String,
  stepId: Schema.String,
  command: Schema.String,
  folder: ShortFolder,
});
export type AllowedForRun = typeof AllowedForRun.Type;

/** A command that the app allowed a step by itself, and when, the oldest first. */
export const AllowedByItself = Schema.Struct({
  stepId: Schema.String,
  command: Schema.String,
  folder: ShortFolder,
  at: Schema.Array(Schema.String),
});
export type AllowedByItself = typeof AllowedByItself.Type;

/** Something that an agent asked, and what the person answered to it here or in its chat. */
export const AnsweredRequest = Schema.Struct({
  requestId: Schema.String,
  stepId: Schema.String,
  title: Schema.String,
  /** The command, file or tool that a permission was about. */
  detail: Schema.optionalKey(Schema.String),
  answer: Schema.String,
});
export type AnsweredRequest = typeof AnsweredRequest.Type;

/** One run of a drawing. `now` is the plain sentence at the top of the screen. */
export const RunView = Schema.Struct({
  runId: Schema.String,
  workId: Schema.String,
  path: PathName,
  branchedFrom: Schema.NullOr(BranchedFrom),
  workflow: Workflow,
  state: RunState,
  now: Schema.String,
  steps: Schema.Array(StepView),
  loops: Schema.Array(LoopView),
  requests: Schema.Array(OpenRequest),
  /**
   * What agents asked and the person answered, the oldest first. Missing when it is nothing. What the
   * person answered to a question of the drawing is the line of that step.
   */
  answered: Schema.optionalKey(Schema.Array(AnsweredRequest)),
  /** What the person can take back. Missing when it is nothing, as always after the end. */
  allowedForRun: Schema.optionalKey(Schema.Array(AllowedForRun)),
  /** Missing when the app never said yes by itself. */
  allowedByItself: Schema.optionalKey(Schema.Array(AllowedByItself)),
  pause: Schema.NullOr(Pause),
  startedAt: Schema.String,
  endedAt: Schema.NullOr(Schema.String),
  mergedAt: Schema.NullOr(Schema.String),
  /** The person removed its folder, so it can be read, but not merged or gone on from. */
  folderRemoved: Schema.optionalKey(Schema.Boolean),
  /** The goal that it was given, where that is another one than the goal of the work now. */
  goal: Schema.optionalKey(Schema.String),
  /**
   * It is greater each time that files of the run may have changed, at most every three seconds. Never
   * saved, and missing when nothing happened in the run since the app was started.
   */
  filesNews: Schema.optionalKey(Schema.Finite),
  /** The number of the drawing of now, which a change of it has to name. Missing in an older view. */
  plan: Schema.optionalKey(Schema.Int),
  /** The steps that have begun, so nobody can change them any more. */
  begun: Schema.optionalKey(Schema.Array(Schema.String)),
  /** Missing in a run that began at its first step. The steps that are `reused` are from that run. */
  begunFrom: Schema.optionalKey(BegunFrom),
});
export type RunView = typeof RunView.Type;
