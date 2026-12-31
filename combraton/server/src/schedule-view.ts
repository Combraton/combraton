// The schedule of a work as its page and the sidebar show it.
import type { DueTime, ScheduleView } from "@combraton/drawing/views";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { AppClock } from "./app-clock.ts";
import { numberedRuns } from "./new-run.ts";
import type { RunRecord } from "./records.ts";
import type { ScheduleRecord, TimeRecord } from "./schedule-records.ts";
import { limitedRuns, scheduleOf, skippedBecauseOf, startOf, timesOf } from "./schedule-store.ts";
import { afterLimit } from "./words.ts";

const MOST_TIMES = 5;

/** A moment that we saved ourselves. */
export const momentOf = (saved: string) => DateTime.toUtc(DateTime.makeUnsafe(saved));

/** Whether a saved moment can be read. It cannot after a hand has changed it, or a disk. */
export const isReadable = (saved: string) => Option.isSome(DateTime.make(saved));

/** Whether its saved times can be read. If not, nobody can say when it starts next, and nothing starts. */
export const canBeCounted = ({
  handledUntil,
  first,
}: Pick<ScheduleRecord, "handledUntil" | "first">) =>
  isReadable(handledUntil) && isReadable(first ?? handledUntil);

/** Counts the due times of a schedule from any moment on. */
export const nextOf = Effect.fnUntraced(function* (
  record: Pick<ScheduleRecord, "times" | "first">,
) {
  const { next } = yield* AppClock;
  const first = record.first === null ? null : momentOf(record.first);
  return (after: DateTime.Utc) => next(record.times, after, first);
});

/** What the person calls the run that this path belongs to. `runs` are all of its work. */
export const numberOf = ({ runId, branchedFrom }: RunRecord, runs: readonly RunRecord[]) =>
  numberedRuns(runs).find(({ run }) => run.runId === (branchedFrom?.runId ?? runId))?.number ?? 1;

/** Both paths of the run that this path belongs to. For the person they are one run. */
const pathsOf = ({ runId, branchedFrom }: RunRecord, runs: readonly RunRecord[]) => {
  const first = branchedFrom?.runId ?? runId;
  return runs.filter((one) => (one.branchedFrom?.runId ?? one.runId) === first);
};

const isOpen = ({ endedAt }: RunRecord) => endedAt === null;

function dueTimeOf({ workId: _workId, runId, ...time }: TimeRecord, runs: readonly RunRecord[]) {
  const run = runs.find((one) => one.runId === runId);
  // A run goes on as long as one of its paths does, also when that one is a new path.
  const now = run && (isOpen(run) ? run : (pathsOf(run, runs).find(isOpen) ?? run));
  const view = now?.view;
  const minutes = run?.seen.endedAtLimit;
  const isCut = time.state === "started" && run?.view?.state === "ended" && minutes !== undefined;
  const dueTime: DueTime = {
    ...time,
    ...(isCut && {
      state: "stoppedAtLimit",
      text: `${time.text} ${afterLimit(minutes)} it was ended.`,
    }),
    run: run && view ? { runId: run.runId, number: numberOf(run, runs), state: view.state } : null,
  };
  return dueTime;
}

// The last due times. The one that started a run that is still open is always among them, however many
// were skipped since: without it no page could say where the question of that run comes from.
const lastTimesOf = Effect.fnUntraced(function* (workId: string, open: readonly string[]) {
  const last = yield* timesOf(workId, MOST_TIMES);
  const [start] = yield* startOf(workId, open);
  if (start === undefined || last.some(({ dueAt }) => dueAt === start.dueAt)) return last;
  return [...last.slice(0, MOST_TIMES - 1), start];
});

/** The schedule of a work, or `null` when it has none. `runs` are all runs of this work. */
export const scheduleViewOf = Effect.fn("scheduleViewOf")(function* (
  workId: string,
  runs: readonly RunRecord[],
) {
  const record = yield* scheduleOf(workId);
  if (record === null) return null;
  const { times, minutes, agreedAt, paused, handledUntil } = record;
  const nextAt =
    paused === null && canBeCounted(record)
      ? (yield* nextOf(record))(momentOf(handledUntil))
      : null;
  // With the path of it that is over: that can be the one that the schedule started.
  const open = runs.filter((run) => pathsOf(run, runs).some(isOpen)).map(({ runId }) => runId);
  const lastTimes = yield* lastTimesOf(workId, open);
  const limited = (yield* limitedRuns()).find(({ runId }) => open.includes(runId));
  const view: ScheduleView = {
    times,
    zone: yield* (yield* AppClock).zone,
    minutes,
    ...(limited && { openRunMinutes: limited.minutes }),
    nextAt: nextAt && DateTime.formatIso(nextAt),
    paused: paused && { why: paused.why, text: paused.text, at: paused.at },
    agreedAt,
    lastTimes: lastTimes.map((time) => dueTimeOf(time, runs)),
    skipped: yield* skippedBecauseOf(workId, open),
  };
  return view;
});
