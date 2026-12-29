// Looks at the clock every few seconds: which work is due, what was missed, and which run has worked for
// as long as it may.
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as Layer from "effect/Layer";

import { AppClock } from "./app-clock.ts";
import { dueTimes, type Missed } from "./due-times.ts";
import { Following } from "./following.ts";
import { Live } from "./live.ts";
import { countWork } from "./schedule-limit.ts";
import type { ScheduleRecord, TimeRecord } from "./schedule-records.ts";
import {
  forgetComing,
  limitedRuns,
  noteTime,
  saveRecord,
  scheduledWorks,
  scheduleOf,
} from "./schedule-store.ts";
import { momentOf, nextOf } from "./schedule-view.ts";
import { startWhenDue } from "./start-when-due.ts";
import { Store } from "./store.ts";
import { whyPaused } from "./why-paused.ts";

const MINUTE = 60_000;
// Longer than any look should take, and shorter than it takes a person to wonder.
const PATIENCE = "4 seconds";

/** What is to do for the schedule of a work now, or `null` when nothing is. */
const whatIsDue = Effect.fnUntraced(function* (workId: string) {
  const record = yield* scheduleOf(workId);
  if (record === null || record.paused !== null) return null;
  const now = yield* (yield* AppClock).now;
  const after = momentOf(record.handledUntil);
  const isPutBack = now.epochMilliseconds < after.epochMilliseconds;
  const pause = yield* whyPaused(record);
  const { inTime, missed } = dueTimes(yield* nextOf(record), { after, now });
  const isNothing = !isPutBack && pause === null && inTime === null && missed === null;
  return isNothing ? null : { record, now, isPutBack, pause, inTime, missed };
});

const rightBefore = (moment: DateTime.Utc) => DateTime.subtractDuration(moment, 1);

/** The clock was put back, so times come again. One that started a run does not start another. */
const beginAgainAt = Effect.fnUntraced(function* (record: ScheduleRecord, now: DateTime.Utc) {
  const since = yield* forgetComing(record.workId, DateTime.formatIso(now));
  // Right before the first of them, or that one would count as looked at.
  const until = since === null ? now : DateTime.min(now, rightBefore(momentOf(since)));
  yield* saveRecord({ ...record, handledUntil: DateTime.formatIso(until) });
});

/** One line for all that were missed in one go. */
const lineOfMissed = (
  workId: string,
  { count, since, last }: Missed,
  openSince: DateTime.Utc,
): TimeRecord => ({
  workId,
  dueAt: DateTime.formatIso(last),
  since: DateTime.formatIso(since),
  count,
  state: "missed",
  text: DateTime.isLessThan(since, openSince)
    ? "Combraton was not running."
    : "This computer slept, or its clock was put forward.",
  runId: null,
});

/** Does what is due for one work. No click on this work comes in between. */
const handle = Effect.fnUntraced(function* (workId: string, openSince: DateTime.Utc) {
  // Looked at again, because a click can have come first.
  const found = yield* whatIsDue(workId);
  if (found === null) return;
  const { record, now, isPutBack, pause, inTime, missed } = found;
  const store = yield* Store;
  if (isPutBack) return yield* store.inOneGo(beginAgainAt(record, now));
  const starts = pause === null ? inTime : null;
  const handledUntil = DateTime.formatIso(starts === null ? now : rightBefore(starts));
  const paused = pause && { ...pause, at: DateTime.formatIso(now) };
  const next = { ...record, handledUntil, paused };
  const save = Effect.gen(function* () {
    if (missed !== null) yield* noteTime(lineOfMissed(workId, missed, openSince));
    yield* saveRecord(next);
  });
  yield* store.inOneGo(save);
  if (starts !== null) yield* startWhenDue(next, starts);
});

const lookAtWork = Effect.fn("lookAtWork")(function* (workId: string, openSince: DateTime.Utc) {
  // Most of the time nothing is due, and then no click has to wait for this.
  if ((yield* whatIsDue(workId)) === null) return;
  yield* (yield* Following)
    .evenUnread(workId)(handle(workId, openSince))
    .pipe(Effect.ensuring((yield* Live).refresh(workId).pipe(Effect.ignore({ log: true }))));
});

const make = Effect.gen(function* () {
  const clock = yield* AppClock;
  const live = yield* Live;
  const openSince = yield* clock.now;
  const fibers = yield* FiberMap.make<string, void, never>();
  let last: DateTime.Utc | null = null;
  let zone = yield* clock.zone;

  // Each on its own, so that a project on a drive that does not answer keeps nobody else waiting.
  const alone = <E, R>(key: string, work: Effect.Effect<void, E, R>) =>
    FiberMap.run(
      fibers,
      key,
      work.pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("A schedule was not looked at", { key }, cause),
        ),
      ),
      { onlyIfMissing: true },
    );

  /** The time that counts as work since the last look. A computer that slept did not work. */
  const passedUntil = (now: DateTime.Utc) => {
    const passed = last === null ? 0 : now.epochMilliseconds - last.epochMilliseconds;
    last = now;
    return Math.min(Math.max(passed, 0), MINUTE);
  };

  const look = Effect.gen(function* () {
    const passed = passedUntil(yield* clock.now);
    for (const run of yield* limitedRuns()) {
      yield* alone(`run ${run.runId}`, countWork(run, passed));
    }
    const works = yield* scheduledWorks();
    const zoneNow = yield* clock.zone;
    // The next time is another moment there.
    if (zoneNow !== zone) yield* Effect.forEach(works, live.refresh, { discard: true });
    zone = zoneNow;
    for (const workId of works) yield* alone(`work ${workId}`, lookAtWork(workId, openSince));
    yield* FiberMap.awaitEmpty(fibers).pipe(Effect.timeoutOption(PATIENCE));
  });
  const services = yield* Effect.context<Effect.Services<typeof look>>();
  yield* clock.everyFewSeconds(
    look.pipe(Effect.ignore({ log: true }), Effect.provideContext(services)),
  );
});

/** Starts what is due for as long as the server is open. */
export const layerSchedules = Layer.effectDiscard(make);
