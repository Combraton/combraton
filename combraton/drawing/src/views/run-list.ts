// All runs of one piece of work, and what the person is told before they start another one.
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { ToldFileView } from "./receipt.ts";
import { BegunFrom, RunView } from "./run-view.ts";

/**
 * Where the changed files of a path are. "removed": the person removed its folder. "unknown": it is
 * not over yet, or nobody could tell.
 */
export const ChangesNow = Schema.Literals([
  "inYourFolder",
  "notInYourFolder",
  "nothingChanged",
  "removed",
  "unknown",
]);
export type ChangesNow = typeof ChangesNow.Type;

/** One path of a run in the list. `line` is its result, or what happened to it, in one line. */
export const PathInList = Schema.Struct({
  ...RunView.mapFields(Struct.pick(["runId", "path", "state", "startedAt", "endedAt", "mergedAt"]))
    .fields,
  line: Schema.String,
  /** The step that failed and that nobody went on from. Missing when there is none. */
  failedStep: Schema.optionalKey(Schema.String),
  changes: ChangesNow,
});
export type PathInList = typeof PathInList.Type;

/**
 * One run of a piece of work, with the new path beside it if there is one. The first run has the
 * number 1. Without `from` it began at the first step. `stepName` is what the step was called in that
 * older run, without keys. Missing when it had no name, or the server cannot tell.
 */
export const RunInList = Schema.Struct({
  number: Schema.Int,
  from: Schema.optionalKey(
    Schema.Struct({ ...BegunFrom.fields, stepName: Schema.optionalKey(Schema.String) }),
  ),
  /** The due time for which the schedule started it. Missing when a person or a program did. */
  dueAt: Schema.optionalKey(Schema.String),
  paths: Schema.Array(PathInList),
});
export type RunInList = typeof RunInList.Type;

/**
 * What another run would be: made from the project as it is now, with the number and the goal here.
 * What `last` changed is in it only when that is "inYourFolder". `outside` are the files that `last`
 * made beside the project and that are still there, or `null` when nobody could tell.
 */
export const RunAgain = Schema.Struct({
  /** The call that starts it names this one too. */
  number: Schema.Int,
  /** The number of the drawing that it runs. The call that starts it names this one. */
  version: Schema.Int,
  goal: Schema.String,
  last: RunInList,
  outside: Schema.NullOr(Schema.Array(ToldFileView)),
  /**
   * The paths of `last` that ran another drawing than this run will, each with what is different now,
   * in a sentence for the person. Missing when all of them ran this one.
   */
  drawingChanged: Schema.optionalKey(
    Schema.Array(Schema.Struct({ runId: Schema.String, what: Schema.String })),
  ),
});
export type RunAgain = typeof RunAgain.Type;

/** A step from which a new run can start, or why none can. */
export const StartPlace = Schema.Union([
  Schema.Struct({
    stepId: Schema.String,
    canStart: Schema.Literal(true),
    /** The steps that do not run: their results and their changes are taken over. */
    kept: Schema.Array(Schema.String),
    /** The steps that run. Nothing that they did or changed in the old run is taken over. */
    again: Schema.Array(Schema.String),
    /** The files are those of this moment. */
    filesFrom: Schema.String,
    /**
     * What the person said to this step after that moment, word for word. The step is told all of it
     * again in the new run, although its old work is left behind. Missing when they said nothing.
     */
    saidLater: Schema.optionalKey(Schema.Array(Schema.String)),
  }),
  Schema.Struct({
    stepId: Schema.String,
    canStart: Schema.Literal(false),
    why: Schema.String,
    nextAction: Schema.String,
  }),
]);
export type StartPlace = typeof StartPlace.Type;

/** From where in one run a new one can start. Only one of the two can go into the person's folder. */
export const StartPlaces = Schema.Struct({
  /** The number that the new run gets. The call that starts it names this one too. */
  number: Schema.Int,
  /** The number of the drawing that it runs. The call that starts it names this one. */
  version: Schema.Int,
  goal: Schema.String,
  /** Every step of the old run. */
  places: Schema.Array(StartPlace),
  /** The step that failed. `null` after a good end, and when no new run can start there. */
  recommended: Schema.NullOr(Schema.String),
});
export type StartPlaces = typeof StartPlaces.Type;
