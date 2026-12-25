// From which steps a second path can go on, for the choice in the question before it starts.
import type { BranchPlace } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";

import { branchPoint } from "./branch-point.ts";
import { checkRun, checkStep } from "./branch.ts";
import { eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";
import { progressOf } from "./view.ts";

/** Every step that a second path can go on from now, with the steps whose results it would keep. */
export const branchPlaces = Effect.fn("branchPlaces")(function* ({
  runId,
}: {
  readonly runId: string;
}) {
  const run = yield* (yield* Store).run(runId);
  const folder = yield* checkRun(run);
  const events = yield* eventsOf(run);
  const { progress } = progressOf(run, events);
  const places = yield* Effect.forEach(progress.workflow.steps, (step) =>
    checkStep({ run, folder, step, progress, events }, { kind: "branch" }).pipe(
      Effect.as<readonly BranchPlace[]>([
        {
          stepId: step.id,
          kept: branchPoint(progress, events, { stepId: step.id, kind: "branch" }).kept,
        },
      ]),
      // A step that nothing can go on from is no choice. Its own panel says why.
      Effect.orElseSucceed(() => []),
    ),
  );
  return { places: places.flat() };
});
