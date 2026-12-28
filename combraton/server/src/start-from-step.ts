// "Start from a step": a new run that begins in the middle of an older one, with the results and the
// files of that moment. It is no second path: the old run stays as it is.
import type { CallInput } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import type { First } from "./branch.ts";
import { chatsToCopy } from "./chats-to-copy.ts";
import { notFound, notNow } from "./errors.ts";
import { Following } from "./following.ts";
import { saidBeforeIn, takenFrom } from "./from-first-path.ts";
import { asInRun, numberedRuns } from "./new-run.ts";
import { stepOf } from "./progress.ts";
import { goalFrom, placeAt, readSource } from "./start-places.ts";
import { beginRun, workToRun } from "./start-run.ts";
import { Store } from "./store.ts";

const press = "press “Start from a step”";

/** Starts it with the drawing that the person looked at. A second click gives the run of the first. */
export const startFromStep = Effect.fn("startFromStep")(function* ({
  runId,
  stepId,
  seen,
}: CallInput<"startFromStep">) {
  const store = yield* Store;
  const following = yield* Following;
  const { workId } = yield* store.run(runId);
  const start = Effect.gen(function* () {
    const { work, workflow: drawn } = yield* workToRun(workId, press, seen);
    const same = (yield* store.runsOf(workId)).find(
      ({ endedAt, plan }) =>
        endedAt === null &&
        plan.begunFrom?.runId === runId &&
        plan.begunFrom.stepId === stepId &&
        Equal.equals(plan.workflow, asInRun(plan, drawn)),
    );
    if (same) {
      yield* following.carryOn(same.runId);
      return { runId: same.runId };
    }
    const source = yield* readSource(runId, drawn);
    const step = stepOf(source.progress, stepId);
    if (step === undefined) return yield* notFound("step");
    const place = placeAt(source, stepId);
    if ("why" in place) return yield* notNow(place.why, place.nextAction);
    const { run, runs, workflow } = source;
    const { files, kept, saidUntil } = place;
    const first: First = { ...source, step };
    // A second path has no number of its own. The person knows it by the one of its first path.
    const firstId = run.branchedFrom?.runId ?? runId;
    const number = 1 + numberedRuns(runs).findIndex((one) => one.run.runId === firstId);
    return yield* beginRun(
      work,
      {
        workflow,
        goal: goalFrom(source, work),
        ...takenFrom(first, { files, kept }),
        saidBefore: saidBeforeIn(first, { stepId, kind: "redo" }, saidUntil),
        continueChats: chatsToCopy(first, { workflow, kept, kind: "redo", given: undefined }),
        begunFrom: { runId, number, stepId },
      },
      press,
    );
  });
  return yield* following.oneByOne(workId)(start);
});
