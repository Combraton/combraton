// Shows pages what the command of a check prints while it works. Pages look once a second. The command
// knows nothing of them, so it is as quick with many pages as with none.
import type { CallInput, CheckNow } from "@combraton/drawing/views";
import { type CheckAtWork, ChecksAtWork, type Printed } from "@combraton/runner";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import { notFound } from "./errors.ts";
import { lastLines } from "./last-lines.ts";
import { Store } from "./store.ts";

/** The time between two looks of a page, and between two times that the lines of a check are made. */
const BETWEEN = 1000;

interface Made {
  readonly at: number;
  readonly of: Printed | null;
  readonly atWork: CheckNow["atWork"];
}

// What was made last for each check, for all pages together. It goes with the check.
const made = new WeakMap<CheckAtWork, Made>();

const atWorkNow = (check: CheckAtWork | null, at: number): CheckNow["atWork"] => {
  if (check === null) return null;
  const { round, startedAt, printed } = check;
  const last = made.get(check);
  const age = last === undefined ? BETWEEN : at - last.at;
  // An age below zero comes from a clock that was put back.
  if (last && (last.of === printed || (age >= 0 && age < BETWEEN))) return last.atWork;
  const lines = printed ? lastLines({ ...printed, goesOn: true }) : { text: "", isCut: false };
  const atWork = { round, startedAt, printedAt: printed?.at ?? null, ...lines };
  made.set(check, { at, of: printed, atWork });
  return atWork;
};

/** What one page is sent of a check: how it is now, and then each second what is new. It never ends. */
export const followCheck = (find: () => CheckAtWork | null): Stream.Stream<CheckNow> =>
  Stream.tick(BETWEEN).pipe(
    Stream.mapEffect(() => Clock.currentTimeMillis),
    Stream.map((at) => atWorkNow(find(), at)),
    Stream.changesWith((before, now) => before === now),
    Stream.map((atWork) => ({ atWork })),
  );

/** Follows the command of one step of a run, also from before it starts and in its next rounds. */
export const watchCheck = Effect.fn("watchCheck")(function* (step: CallInput<"watchCheck">) {
  const { plan } = yield* (yield* Store).run(step.runId);
  if (!plan.workflow.steps.some(({ id }) => id === step.stepId)) return yield* notFound("step");
  const { find } = yield* ChecksAtWork;
  return followCheck(() => find(step));
});
