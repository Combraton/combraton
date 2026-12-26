// From which steps a second path can go on, for the choice in the question before it starts.
import type { BranchPlace } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";

import { branchPoint } from "./branch-point.ts";
import { checkRun, checkStep } from "./branch.ts";
import { notFound } from "./errors.ts";
import { stepOf } from "./progress.ts";
import { eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";
import { progressOf } from "./view.ts";

/**
 * Every step that a second path can go on from now, with the steps whose results it would keep. With
 * `redo` only that step, when it is done again. When it cannot be, the refusal says why.
 */
export const branchPlaces = Effect.fn("branchPlaces")(function* ({
  runId,
  redo,
}: {
  readonly runId: string;
  readonly redo?: string;
}) {
  const run = yield* (yield* Store).run(runId);
  const folder = yield* checkRun(run);
  const events = yield* eventsOf(run);
  const { progress } = progressOf(run, events);
  const placeOf = (stepId: string, kind: "branch" | "redo"): BranchPlace => ({
    stepId,
    kept: branchPoint(progress, events, { stepId, kind }).kept,
  });
  if (redo !== undefined) {
    const step = stepOf(progress, redo);
    if (step === undefined) return yield* notFound("step");
    yield* checkStep({ run, folder, step, progress, events }, { kind: "redo" });
    return { places: [placeOf(redo, "redo")] };
  }
  const places = yield* Effect.forEach(progress.workflow.steps, (step) =>
    checkStep({ run, folder, step, progress, events }, { kind: "branch" }).pipe(
      Effect.as<readonly BranchPlace[]>([placeOf(step.id, "branch")]),
      // A step that nothing can go on from is no choice. Its own panel says why.
      Effect.orElseSucceed(() => []),
    ),
  );
  return { places: places.flat() };
});
