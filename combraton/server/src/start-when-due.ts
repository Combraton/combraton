// A due time that is there now: it starts a run in the same way as the person's press does, or it says
// why not. It never answers, allows or merges anything.
import { agentNames, listed, type Workflow } from "@combraton/drawing";
import type { CallError, RunState } from "@combraton/drawing/views";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { setupIn } from "./agreement.ts";
import { AppClock } from "./app-clock.ts";
import { isInTime } from "./due-times.ts";
import { notNow } from "./errors.ts";
import { chatBefore, fromChat } from "./from-chat.ts";
import { untilRead } from "./going-on.ts";
import { stepsToDo } from "./models.ts";
import { ReadyAgents } from "./ready-agents.ts";
import type { RunRecord, WorkRecord } from "./records.ts";
import { agentOf } from "./run-past.ts";
import type { ScheduleRecord, TimeRecord } from "./schedule-records.ts";
import { limitRun, noteTime, saveRecord } from "./schedule-store.ts";
import { numberOf } from "./schedule-view.ts";
import { beginRun, goalToRun, workToRun } from "./start-run.ts";
import { Store } from "./store.ts";
import { inMinutes } from "./words.ts";

const press = "switch the schedule on";
const MINUTE = 60_000;

// It would be the same at every next time, until the person mends it.
const lasting: ReadonlySet<CallError["reason"]> = new Set([
  "notFound",
  "notGit",
  "noCommit",
  "setupNeeded",
  "cannotRun",
]);

/** A line about one due time. */
const lineFor = (
  { workId }: ScheduleRecord,
  due: DateTime.Utc,
  about: Pick<TimeRecord, "state" | "text" | "runId">,
): TimeRecord => {
  const dueAt = DateTime.formatIso(due);
  return { workId, dueAt, since: dueAt, count: 1, ...about };
};

const urgent: readonly RunState[] = ["needsYou", "running", "paused"];
const doing: Partial<Record<RunState, string>> = {
  needsYou: "still waited for your answer",
  paused: "stood still",
};

/** The open run that keeps the next one back, and what it did at that moment. */
function openOne(runs: readonly RunRecord[]) {
  const open = runs.filter(({ endedAt }) => endedAt === null);
  const stateOf = ({ view }: RunRecord) => view?.state ?? "running";
  const [first] = urgent.flatMap((state) => open.filter((run) => stateOf(run) === state));
  const run = first ?? open[0];
  if (run === undefined) return null;
  const name = `${run.path === "second" ? "The new path of run" : "Run"} ${numberOf(run, runs)}`;
  const does = doing[stateOf(run)] ?? "was still at work";
  return { runId: run.runId, text: `${name} ${does}, so no other one started.` };
}

/** Nobody is there to sign in an agent. So a run that would only fail at its first step is not made. */
const refuseNotReady = Effect.fnUntraced(function* (
  { startedFromStep }: WorkRecord,
  workflow: Workflow,
) {
  const agents = new Set(
    stepsToDo({ workflow, startedFromStep }).flatMap((step) => agentOf(step) ?? []),
  );
  const ready = yield* (yield* ReadyAgents).list;
  const missing = [...agents].filter((agent) => !ready.includes(agent));
  if (missing.length === 0) return;
  const names = listed(missing.map((agent) => agentNames[agent]));
  return yield* notNow(
    `${names} could not work: not installed, switched off or not signed in.`,
    "Look at the agents in the settings.",
  );
});

/**
 * What the run takes from the chat that the work began in: what the person said yes to, and nothing
 * that was written there later. Their own start reads the chat anew.
 */
const chatAsAgreed = Effect.fnUntraced(function* (
  { fromChat: kept }: ScheduleRecord,
  work: WorkRecord,
  workflow: Workflow,
) {
  // Read all the same: it refuses while an agent still works there.
  const now = yield* fromChat(work, workflow, press);
  if (kept === null) return now;
  if ((yield* chatBefore(work.startedFromChat)) !== null) return kept;
  // It was deleted. What it said is still told, but no agent can go on in a copy of it.
  const reused = kept.reused.map((one) => ({ ...one, chatId: null }));
  return { ...kept, reused, continueChats: [] };
});

/** The same as the person's own start, with the due time in the run and with its limit. */
const begin = Effect.fnUntraced(function* (record: ScheduleRecord, due: DateTime.Utc) {
  const { workId, agreed, minutes } = record;
  yield* untilRead(workId);
  const { work, workflow } = yield* workToRun(workId, press, agreed.version);
  yield* refuseNotReady(work, workflow);
  const goal = agreed.goal ?? (yield* goalToRun(work, press));
  const dueAt = DateTime.formatIso(due);
  // Not as they are now: they can have changed since somebody looked whether to pause.
  const place = { projectFolder: agreed.folder, setup: setupIn(agreed) };
  const about = { ...(yield* chatAsAgreed(record, work, workflow)), ...place, goal, dueAt };
  const beside = Effect.fnUntraced(function* (runId: string) {
    const now = yield* (yield* AppClock).now;
    // A slow drive or a sleeping computer can hold back all that came before this.
    if (!isInTime(due, now)) return yield* notNow("The computer took too long to start it.");
    const late = Math.floor((now.epochMilliseconds - due.epochMilliseconds) / MINUTE);
    const text = late < 1 ? "It started in time." : `It started ${inMinutes(late)} late.`;
    if (!(yield* noteTime(lineFor(record, due, { state: "started", text, runId })))) {
      return yield* notNow("This time was used already.");
    }
    yield* limitRun(runId, minutes);
    yield* saveRecord({ ...record, handledUntil: dueAt });
  });
  yield* beginRun(work, about, press, beside);
});

/** Says why nothing started. A reason that stays pauses the schedule, or it would fail each time. */
const refuse = Effect.fnUntraced(function* (
  record: ScheduleRecord,
  due: DateTime.Utc,
  { reason, message, nextAction }: CallError,
) {
  const isNew = yield* noteTime(
    lineFor(record, due, { state: "refused", text: message, runId: null }),
  );
  const at = DateTime.formatIso(yield* (yield* AppClock).now);
  const isLasting = isNew && lasting.has(reason);
  const text = `${message} ${nextAction}`;
  const paused = isLasting ? { why: "cannotStart" as const, text, at } : null;
  yield* saveRecord({ ...record, handledUntil: DateTime.formatIso(due), paused });
});

/** Uses this due time: for a run, or for one line that says why there is none. */
export const startWhenDue = Effect.fn("startWhenDue")(function* (
  record: ScheduleRecord,
  due: DateTime.Utc,
) {
  const store = yield* Store;
  /** Uses it up when a run is open, and says whether one is. */
  const skip = Effect.gen(function* () {
    const open = openOne(yield* store.runsOf(record.workId));
    if (open === null) return false;
    yield* noteTime(lineFor(record, due, { state: "skipped", ...open }));
    yield* saveRecord({ ...record, handledUntil: DateTime.formatIso(due) });
    return true;
  });
  if (yield* store.inOneGo(skip)) return;
  yield* begin(record, due).pipe(
    Effect.catch(
      Effect.fnUntraced(function* (error) {
        // One can have begun meanwhile, by a second server on the same data.
        if (!(yield* store.inOneGo(skip))) yield* store.inOneGo(refuse(record, due, error));
      }),
    ),
  );
});
