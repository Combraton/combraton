// A work with a schedule, and a clock that the test turns, for the tests about both.
import type { ScheduleTimes, WorkView } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import { expect } from "@effect/vitest";

import type { Handlers } from "../src/index.ts";
import { createWork, projectId, setup, type TestPlace, watchUntil } from "./testkit.ts";

/** Every day at nine. The clock of a test begins on 28 December 2026 at eight. */
export const atNine: ScheduleTimes = { kind: "days", at: "09:00", weekdays: [0, 1, 2, 3, 4, 5, 6] };
/** Every hour from nine on. */
export const everyHour: ScheduleTimes = { kind: "hours", every: 1, firstAt: "09:00" };

/** What the page shows of a work now. */
export const shown = (server: Handlers, workId: string): Effect.Effect<WorkView, Error> =>
  watchUntil(server, workId, () => true).pipe(Effect.orDie);

/** The schedule of a work on its page now. */
export const scheduleNow = Effect.fnUntraced(function* (server: Handlers, workId: string) {
  const { schedule } = yield* shown(server, workId);
  if (schedule === undefined) throw new Error("This work has no schedule.");
  return schedule;
});

/** Reads what a schedule would run and says yes to it. */
export const switchOn = Effect.fnUntraced(function* (
  server: Handlers,
  workId: string,
  times: ScheduleTimes = atNine,
  minutes = 60,
) {
  const { agree } = yield* server.toSchedule({ workId, times });
  yield* server.saveSchedule({ workId, times, minutes, agree });
});

/** A work that has not run yet and has a schedule. */
export const scheduled = Effect.fnUntraced(function* (
  server: Handlers,
  times: ScheduleTimes = atNine,
  minutes = 60,
) {
  yield* server.saveProjectSetup({ projectId, setup });
  const { workId } = yield* createWork(server);
  yield* switchOn(server, workId, times, minutes);
  return workId;
});

/** Turns the clock to this time of a day in December 2026, "28 09:00", and lets the server look. */
export const lookAt = Effect.fnUntraced(function* ({ clock }: TestPlace, time: string) {
  const [day, hours] = time.split(" ");
  clock.now = `2026-12-${day}T${hours}${hours?.length === 5 ? ":00" : ""}Z`;
  yield* clock.look;
});

/** The lines about the last due times: day and time, what became of it, and why. */
export const lines = Effect.fnUntraced(function* (server: Handlers, workId: string) {
  const { lastTimes } = yield* scheduleNow(server, workId);
  return lastTimes.map(({ dueAt, state, count, text }) => {
    const times = count === 1 ? "" : ` x${count}`;
    return `${dueAt.slice(8, 16).replace("T", " ")} ${state}${times}: ${text}`;
  });
});

/** The runs of a work, the oldest first. */
export const runsOf = (server: Handlers, workId: string) =>
  Effect.map(server.listRuns({ workId }), ({ runs }) => runs.toReversed());

/** Expects so many runs, and gives the id of the last one. */
export const lastRun = Effect.fnUntraced(function* (
  server: Handlers,
  workId: string,
  count: number,
) {
  const runs = yield* runsOf(server, workId);
  expect(runs).toHaveLength(count);
  return runs.at(-1)?.paths[0]?.runId ?? "";
});
