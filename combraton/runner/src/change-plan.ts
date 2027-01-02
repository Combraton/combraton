// The person changes the drawing of a run, or goes on after its end.
import { checkWorkflow, emptyBlanks, type Problem, type Workflow } from "@combraton/drawing";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { RunnerError } from "./errors.ts";
import { readHistory } from "./history.ts";
import { changedAfterStart } from "./plan.ts";
import type { NumberedRunEvent, RunEvent } from "./run-events.ts";
import { RunEngine, start } from "./run-engine.ts";
import { RunLog } from "./run-log.ts";
import type { NewPlan } from "./runs.ts";

const refuse = (message: string) => new RunnerError({ why: "notNow", message });

const mustFix = (workflow: Workflow): readonly Problem[] =>
  [...checkWorkflow(workflow, "person").problems, ...emptyBlanks(workflow, {})].filter(
    ({ level }) => level === "mustFix",
  );

/**
 * What keeps the new drawing from running. What the drawing of now has already does not count: the
 * person's own answers were filled into it before the run, and they may hold what a drawing may not.
 */
const newProblem = (now: Workflow, next: Workflow) => {
  const known = mustFix(now);
  return mustFix(next).find((one) => !known.some((other) => Equal.equals(one, other)));
};

/**
 * The event that gives a run its new drawing after these events, or why it cannot have that one. The
 * server asks the same before the person presses anything, so there is one rule for both.
 */
export const planEventFor = Effect.fnUntraced(function* (
  { input, workflow, words, proposedBy, basedOn }: NewPlan,
  events: readonly NumberedRunEvent[],
) {
  const last = events.at(-1)?.event.type;
  if (last === "ended") return yield* refuse("This run is over.");
  const history = readHistory(input, events);
  if (history.plan !== basedOn) {
    return yield* refuse("This workflow has changed since you looked at it.");
  }
  const step = changedAfterStart(history, workflow);
  if (step !== null) {
    return yield* refuse(`“${step.name}” has begun already, so it stays as it is.`);
  }
  const problem = newProblem(history.input.workflow, workflow);
  if (problem !== undefined) return yield* refuse(problem.text);
  const type = last === "finished" ? ("wentOn" as const) : ("planChanged" as const);
  return { type, workflow, words, proposedBy } satisfies RunEvent;
});

/**
 * Saves the new drawing, when nothing speaks against it at the very moment it is saved. After that
 * the run looks anew what comes next. After the end, a new part of the run starts.
 */
export const changePlan = Effect.fn("DrawingRuns.changePlan")(function* (how: NewPlan) {
  const { input } = how;
  let goesOn = false;
  yield* (yield* RunLog).decide(input.runId, (events) =>
    Effect.map(planEventFor(how, events), (event) => {
      goesOn = event.type === "wentOn";
      return [event];
    }),
  );
  if (goesOn) return yield* start(input);
  yield* (yield* RunEngine).wake(input.runId);
  // Closing the page must not leave a saved change that nobody was woken for.
}, Effect.uninterruptible);
