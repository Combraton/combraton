// Looks at the clock every few seconds: which work is due, what was missed, and which run has worked for
// as long as it may.
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as FiberMap from "effect/FiberMap";
import * as Layer from "effect/Layer";

import { AppClock } from "./app-clock.ts";
import { dueTimes, type Missed } from "./due-times.ts";
import { Following } from "./following.ts";
import { Live } from "./live.ts";
import { isResting, type RestingSchedules } from "./resting-schedules.ts";
import { countWork } from "./schedule-limit.ts";
import type { ScheduleRecord, TimeRecord } from "./schedule-records.ts";
import {
  forgetComing,
  limitedRuns,
  noteTime,
  saveRecord,
  scheduleMarks,
  scheduleOf,
} from "./schedule-store.ts";
import { canBeCounted, momentOf, nextOf } from "./schedule-view.ts";
import { startWhenDue } from "./start-when-due.ts";
import { Store } from "./store.ts";
import { type Before, whyMissed } from "./why-missed.ts";
import { stillPaused, whyPaused } from "./why-paused.ts";

const MINUTE = 60_000;
// Longer than any look should take, and shorter than it takes a person to wonder.
const PATIENCE = "4 seconds";
// Its saved time cannot be read, so it starts nothing until the person says yes again.
const unreadable = "unreadable" as const;

/** A paused schedule starts nothing. But why it is paused is said anew when more has changed. */
const toSayAnew = Effect.fnUntraced(function* (
  record: ScheduleRecord,
  before: NonNullable<ScheduleRecord["paused"]>,
) {
  const paused = yield* stillPaused(record, before);
  if (Equal.equals(paused, before)) return { restsUntil: Infinity };
  return { restsUntil: null, anew: { ...record, paused } };
});

/** What is to do for the schedule of a work now, or until when nothing is. */
const whatIsDue = Effect.fnUntraced(function* (workId: string) {
  const record = yield* scheduleOf(workId);
  if (record === null) return { restsUntil: Infinity };
  if (record.paused !== null) return yield* toSayAnew(record, record.paused);
  if (!canBeCounted(record)) return { restsUntil: unreadable };
  const clock = yield* AppClock;
  const now = yield* clock.now;
  const zone = yield* clock.zone;
  const after = momentOf(record.handledUntil);
  const isPutBack = now.epochMilliseconds < after.epochMilliseconds;
  const pause = yield* whyPaused(record);
  const next = yield* nextOf(record);
  const { inTime, missed } = dueTimes(next, { after, now });
  const isSame = !isPutBack && pause === null && zone === record.zone;
  if (isSame && inTime === null && missed === null) {
    return { restsUntil: next(after)?.epochMilliseconds ?? Infinity };
  }
  return { restsUntil: null, record, now, zone, isPutBack, pause, inTime, missed };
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
  text: string,
): TimeRecord => ({
  workId,
  dueAt: DateTime.formatIso(last),
  since: DateTime.formatIso(since),
  count,
  state: "missed",
  text,
  runId: null,
});

/** Does what is due for one work. No click on this work comes in between. */
const handle = Effect.fnUntraced(function* (workId: string, before: () => Before) {
  // Looked at again, because a click can have come first.
  const found = yield* whatIsDue(workId);
  if (found.restsUntil !== null) return;
  if ("anew" in found) return yield* saveRecord(found.anew);
  const { record, now, zone, isPutBack, pause, inTime, missed } = found;
  const store = yield* Store;
  if (isPutBack) return yield* store.inOneGo(beginAgainAt(record, now));
  const starts = pause === null ? inTime : null;
  const handledUntil = DateTime.formatIso(starts === null ? now : rightBefore(starts));
  const paused = pause && { ...pause, at: DateTime.formatIso(now) };
  const next = { ...record, handledUntil, paused, zone };
  const save = Effect.gen(function* () {
    if (missed !== null) {
      const text = whyMissed(missed, record, { ...before(), zone });
      yield* noteTime(lineOfMissed(workId, missed, text));
    }
    yield* saveRecord(next);
  });
  yield* store.inOneGo(save);
  if (starts !== null) yield* startWhenDue(next, starts);
});

/**
 * Looks closely at one work. It gives until when nothing is due, `null` when something was, or that its
 * time cannot be read.
 */
const lookAtWork = Effect.fn("lookAtWork")(function* (workId: string, before: () => Before) {
  // Most of the time nothing is due, and then no click has to wait for this.
  const { restsUntil } = yield* whatIsDue(workId);
  if (restsUntil !== null) return restsUntil;
  yield* (yield* Following)
    .evenUnread(workId)(handle(workId, before))
    .pipe(Effect.ensuring((yield* Live).refresh(workId).pipe(Effect.ignore({ log: true }))));
  return null;
});

/** Remembers when somebody looked at the clock. */
const makeLooks = (openSince: DateTime.Utc) => {
  let last: DateTime.Utc | null = null;
  let gap: Before["gap"] = null;
  return {
    before: (): Before => ({ openSince, gap }),
    /** The time that counts as work since the last look. A computer that slept did not work. */
    passedUntil: (now: DateTime.Utc) => {
      const passed = last === null ? 0 : now.epochMilliseconds - last.epochMilliseconds;
      const from = last ?? openSince;
      if (now.epochMilliseconds - from.epochMilliseconds > MINUTE) gap = { from, until: now };
      last = now;
      return Math.min(Math.max(passed, 0), MINUTE);
    },
  };
};

/** Remembers which works need no closer look for now. */
const makeCloseLooks = (before: () => Before) => {
  const resting: RestingSchedules = new Map();
  // The log says it once of each, and not at every look.
  const saidUnreadable = new Set<string>();
  const lookClosely = Effect.fnUntraced(function* (workId: string, mark: string, now: number) {
    resting.delete(workId);
    const found = yield* lookAtWork(workId, before);
    if (found !== unreadable) saidUnreadable.delete(workId);
    else if (!saidUnreadable.has(workId)) {
      saidUnreadable.add(workId);
      yield* Effect.logWarning("A schedule has a time that cannot be read, so it starts nothing", {
        workId,
      });
    }
    const until = found === unreadable ? Infinity : found;
    if (until !== null) resting.set(workId, { mark, lookedAt: now, until });
  });
  /** A closer look for each work that may have something to do at this moment. */
  return (
    marks: ReadonlyMap<string, string>,
    { now, zone }: { readonly now: DateTime.Utc; readonly zone: string },
  ) => {
    for (const workId of resting.keys()) if (!marks.has(workId)) resting.delete(workId);
    return [...marks].flatMap(([workId, row]) => {
      const mark = `${zone} ${row}`;
      const time = now.epochMilliseconds;
      if (isResting(resting.get(workId), mark, time)) return [];
      return [{ workId, lookClosely: lookClosely(workId, mark, time) }];
    });
  };
};

const make = Effect.gen(function* () {
  const clock = yield* AppClock;
  const live = yield* Live;
  const { before, passedUntil } = makeLooks(yield* clock.now);
  const closeLooks = makeCloseLooks(before);
  const fibers = yield* FiberMap.make<string, void, never>();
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

  const look = Effect.gen(function* () {
    const now = yield* clock.now;
    const passed = passedUntil(now);
    for (const run of yield* limitedRuns()) {
      yield* alone(`run ${run.runId}`, countWork(run, passed));
    }
    const marks = yield* scheduleMarks();
    const zoneNow = yield* clock.zone;
    // The next time is another moment there.
    if (zoneNow !== zone) yield* Effect.forEach(marks.keys(), live.refresh, { discard: true });
    zone = zoneNow;
    for (const { workId, lookClosely } of closeLooks(marks, { now, zone })) {
      yield* alone(`work ${workId}`, lookClosely);
    }
    yield* FiberMap.awaitEmpty(fibers).pipe(Effect.timeoutOption(PATIENCE));
  });
  const services = yield* Effect.context<Effect.Services<typeof look>>();
  yield* clock.everyFewSeconds(
    look.pipe(Effect.ignore({ log: true }), Effect.provideContext(services)),
  );
});

/** Starts what is due for as long as the server is open. */
export const layerSchedules = Layer.effectDiscard(make);
