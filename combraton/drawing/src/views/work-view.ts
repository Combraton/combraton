// One piece of work: a goal, its drawing, and one or two runs of it.
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { Problem } from "../check.ts";
import { AgentId, Workflow } from "../workflow.ts";
import { StepWriting } from "./ask-for-change.ts";
import { OpenProposal } from "./proposal.ts";
import { RunState, RunView, StepState, StepView } from "./run-view.ts";
import { ScheduleView } from "./schedule.ts";

/** Where a piece of work is. "drawing" means that an agent is drawing it right now. */
export const WorkState = Schema.Literals([
  "drawing",
  "couldNotDraw",
  "draft",
  ...RunState.literals,
]);
export type WorkState = typeof WorkState.Type;

/** Who or what made the drawing. */
export const Origin = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("agent"), agent: AgentId }),
  Schema.Struct({
    kind: Schema.Literal("template"),
    templateId: Schema.String,
    name: Schema.String,
  }),
  Schema.Struct({ kind: Schema.Literal("chat"), chatId: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("person"),
    /** The work that this one is a copy of. */
    copyOf: Schema.optionalKey(Schema.String),
  }),
]);
export type Origin = typeof Origin.Type;

/** When the last change of a drawing was made, and the proposal if one was applied or taken back. */
export const LastChanged = Schema.Struct({
  at: Schema.String,
  proposalId: Schema.optionalKey(Schema.String),
});
export type LastChanged = typeof LastChanged.Type;

/** A piece of work in the sidebar, with its agents' chats folded under it. */
export const WorkRow = Schema.Struct({
  workId: Schema.String,
  projectId: Schema.String,
  title: Schema.String,
  state: WorkState,
  stepsDone: Schema.Int,
  steps: Schema.Int,
  /** How many questions and permissions wait for the person. */
  requests: Schema.Int,
  /** Their ids, so that a new one in the place of an answered one is seen. */
  requestIds: Schema.Array(Schema.String),
  /** The runs that paused on their own. Those that the person stopped are not among them. */
  pausedRunIds: Schema.Array(Schema.String),
  now: Schema.String,
  updatedAt: Schema.String,
  archived: Schema.Boolean,
  /** The person's own chat that the work began in. It is among `chats` when a card stands for it. */
  startedFromChat: Schema.NullOr(Schema.String),
  /** `stepId` is `null` for the chat of the agent that drew. */
  chats: Schema.Array(
    Schema.Struct({
      stepId: Schema.NullOr(Schema.String),
      name: Schema.String,
      chatId: Schema.String,
      state: StepState,
      /** When its step ended. `null` while it works, needs the person or waits. */
      endedAt: Schema.NullOr(Schema.String),
    }),
  ),
  /** Every chat that the work started, also in earlier rounds and runs. Never the person's own. */
  heldChatIds: Schema.Array(Schema.String),
  /** The chats that cannot go on, because the person removed the folder they worked in. */
  closedChatIds: Schema.optional(Schema.Array(Schema.String)),
  /** Missing when it has none. */
  schedule: Schema.optionalKey(ScheduleView),
});
export type WorkRow = typeof WorkRow.Type;

/** The checker while an agent draws. */
export const DrawingCheck = Schema.Struct({
  /** Whether it reads the drawing at this moment. */
  isAtWork: Schema.Boolean,
  /** Why it sent the drawing back last: the first thing to mend, and how many more there are. */
  found: Schema.NullOr(Schema.Struct({ text: Schema.String, more: Schema.Int })),
});
export type DrawingCheck = typeof DrawingCheck.Type;

/** Everything the drawing screen needs about one piece of work. */
export const WorkView = Schema.Struct({
  workId: Schema.String,
  projectId: Schema.String,
  goal: Schema.String,
  title: Schema.String,
  origin: Origin,
  state: WorkState,
  /** The chat it began in, and the step it became. That is `null` while nothing is drawn. */
  startedFromChat: Schema.NullOr(
    Schema.Struct({ chatId: Schema.String, stepId: Schema.NullOr(Schema.String) }),
  ),
  /** The drawing as it is now, with its blanks not filled. `null` while there is none. */
  workflow: Schema.NullOr(Workflow),
  /** What the person filled into the blanks, by the id of the blank. */
  values: Schema.Record(Schema.String, Schema.String),
  /**
   * The number of this drawing with its answers. A new number means that something in them is
   * different.
   */
  version: Schema.Int,
  problems: Schema.Array(Problem),
  canRun: Schema.Boolean,
  /** The last time that an agent drew here, or changed the drawing. `null` when none ever did. */
  drawnBy: Schema.NullOr(
    Schema.Struct({
      agent: AgentId,
      /** `null` is the person's usual one. */
      model: Schema.optionalKey(Schema.NullOr(Schema.String)),
      /** Whether it is at work now. That can be during a run too, and then `state` is the run's. */
      isDrawing: Schema.Boolean,
      chatId: Schema.NullOr(Schema.String),
      startedAt: Schema.String,
      /** What the checker did with this drawing so far. Missing before that, and once it is drawn. */
      checker: Schema.optionalKey(DrawingCheck),
      /** Only where it writes one step, until the person has decided on that. `state` stays "draft". */
      mends: Schema.optionalKey(StepWriting),
    }),
  ),
  /** Whether somebody edited the drawing or an answer in it. Missing where there is no draft. */
  changedByHand: Schema.optionalKey(Schema.Boolean),
  /** Why the draft that this work should take the place of is still there. A sentence, or `null`. */
  oldDraftStays: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** How often the checker sent the drawing back to the agent. */
  sentBack: Schema.Int,
  /** The last change of which there is a sentence. */
  lastChange: Schema.NullOr(Schema.String),
  /** When that change was made, and by which proposal. Missing when an older app saved the sentence. */
  lastChanged: Schema.optionalKey(LastChanged),
  /** When somebody last edited the drawing or an answer in it. Missing when nobody kept that. */
  changedByHandAt: Schema.optionalKey(Schema.String),
  /** When it starts by itself. Missing when it has no schedule. */
  schedule: Schema.optionalKey(ScheduleView),
  /** The chat about this whole workflow. Missing before the person wrote the first words there. */
  workflowChatId: Schema.optionalKey(Schema.String),
  /** What the agent of that chat proposed and nobody decided yet. Missing when there is nothing. */
  proposal: Schema.optionalKey(OpenProposal),
  /**
   * The newest run with the path "first", and the "second" that came from it if there is one. The
   * calls `listRuns` and `showRun` give the older ones.
   */
  runs: Schema.Array(RunView),
});
export type WorkView = typeof WorkView.Type;

/**
 * What the server sends about one piece of work: first the whole, then only what changed. A new
 * run comes as a new "whole", because the other updates cannot carry its drawing.
 */
export const WorkUpdate = Schema.Union([
  Schema.Struct({ type: Schema.Literal("whole"), work: WorkView }),
  Schema.Struct({ type: Schema.Literal("step"), runId: Schema.String, step: StepView }),
  Schema.Struct({
    type: Schema.Literal("run"),
    run: RunView.mapFields(Struct.omit(["workflow", "steps"])),
  }),
  Schema.Struct({
    type: Schema.Literal("draft"),
    work: WorkView.mapFields(Struct.omit(["runs"])),
  }),
]);
export type WorkUpdate = typeof WorkUpdate.Type;

/** What the server sends about the sidebar's list: first all rows, then each row that changed. */
export const WorkListUpdate = Schema.Union([
  Schema.Struct({ type: Schema.Literal("whole"), rows: Schema.Array(WorkRow) }),
  Schema.Struct({ type: Schema.Literal("row"), row: WorkRow }),
]);
export type WorkListUpdate = typeof WorkListUpdate.Type;

const changeRun = (work: WorkView, runId: string, change: (run: RunView) => RunView): WorkView => ({
  ...work,
  runs: work.runs.map((run) => (run.runId === runId ? change(run) : run)),
});

/**
 * The view after an update. Everything that did not change stays the same object, so the screen
 * draws only what did. Updates that come before the first "whole", or name an unknown run or step,
 * change nothing.
 */
export function applyWorkUpdate(work: WorkView | null, update: WorkUpdate): WorkView | null {
  if (update.type === "whole") return update.work;
  if (work === null) return null;
  switch (update.type) {
    case "draft":
      return { ...update.work, runs: work.runs };
    case "run":
      // What is missing in the update is gone from the run too.
      return changeRun(work, update.run.runId, ({ workflow, steps }) => ({
        ...update.run,
        workflow,
        steps,
      }));
    case "step":
      return changeRun(work, update.runId, (run) => ({
        ...run,
        steps: run.steps.map((step) => (step.stepId === update.step.stepId ? update.step : step)),
      }));
  }
}

/** The rows after an update. A changed row keeps its place, and a new one comes first. */
export function applyWorkListUpdate(
  rows: readonly WorkRow[],
  update: WorkListUpdate,
): readonly WorkRow[] {
  if (update.type === "whole") return update.rows;
  const known = rows.some((row) => row.workId === update.row.workId);
  if (!known) return [update.row, ...rows];
  return rows.map((row) => (row.workId === update.row.workId ? update.row : row));
}
