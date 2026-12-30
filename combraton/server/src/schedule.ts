// What the person does with the schedule of a work: reads what it would run, makes it, pauses it, removes
// it. Only a person may, as `onlyAPerson.ts` of the app says.
import type { Workflow } from "@combraton/drawing";
import type { AgreedTo, CallInput, ProjectSetup, ScheduleTimes } from "@combraton/drawing/views";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { AppClock } from "./app-clock.ts";
import { notFound, notNow, wrongInput } from "./errors.ts";
import { Following } from "./following.ts";
import { fromChat } from "./from-chat.ts";
import { Live } from "./live.ts";
import { checkModels } from "./models.ts";
import type { ScheduleRecord } from "./schedule-records.ts";
import { removeRecord, saveRecord, scheduleOf } from "./schedule-store.ts";
import { momentOf } from "./schedule-view.ts";
import { checkProject, goalToRun, workToRun } from "./start-run.ts";

const press = "switch the schedule on";

interface ToRun extends Pick<AgreedTo, "version" | "folder" | "goal"> {
  readonly workflow: Workflow;
  readonly setup: ProjectSetup | null;
}

/** All that a run of this drawing starts on the computer without a question, and where. */
export const agreementOf = ({ version, folder, goal, workflow, setup }: ToRun): AgreedTo => {
  const prepare = setup?.prepareCommand ?? null;
  return {
    version,
    folder,
    commands: [
      ...(prepare === null ? [] : [{ stepId: null, command: prepare }]),
      ...workflow.steps.flatMap((step) =>
        step.kind === "check" ? [{ stepId: step.id, command: step.command }] : [],
      ),
    ],
    copyFiles: setup?.copyFiles ?? [],
    ...(goal !== undefined && { goal }),
  };
};

/** What gets a new folder ready, as the person said yes to it. */
export const setupIn = ({ commands, copyFiles }: AgreedTo): ProjectSetup => ({
  prepareCommand: commands.find(({ stepId }) => stepId === null)?.command ?? null,
  copyFiles,
});

/** What a schedule would run now. Refused with a sentence when the work cannot run without help. */
const toAgree = Effect.fnUntraced(function* (workId: string) {
  const { work, workflow } = yield* workToRun(workId, press);
  const { projectFolder: folder, setup } = yield* checkProject(work.projectId, press);
  // The card of a chat is done already, as in every run.
  const { startedFromStep: stepId } = work;
  yield* checkModels({ workflow, reused: stepId === null ? [] : [{ stepId }] });
  const goal = yield* goalToRun(work, press);
  const taken = yield* fromChat(work, workflow, press);
  const agree = agreementOf({ version: work.version, folder, goal, workflow, setup });
  return { agree, workflow, fromChat: work.startedFromChat === null ? null : taken };
});

/**
 * The first due time from now on, and the schedule of this work, if it has these times already. One
 * that counts hours then goes on from where it began.
 */
const firstTime = Effect.fnUntraced(function* (workId: string, times: ScheduleTimes) {
  const clock = yield* AppClock;
  const before = yield* scheduleOf(workId);
  const same = before !== null && Equal.equals(before.times, times) ? before : null;
  const first = same === null || same.first === null ? null : momentOf(same.first);
  const next = clock.next(times, yield* clock.now, first);
  if (next === null) return yield* wrongInput("This time never comes.", "Pick another time.");
  return { same, nextAt: DateTime.formatIso(next) };
});

/** What the person reads before they switch a schedule on. It saves nothing. */
export const toSchedule = Effect.fn("toSchedule")(function* ({
  workId,
  times,
}: CallInput<"toSchedule">) {
  const { agree } = yield* toAgree(workId);
  const { nextAt } = yield* firstTime(workId, times);
  return { agree, zone: yield* (yield* AppClock).zone, nextAt };
});

/** The record that this input makes. One that goes on with the same times misses none of them. */
const recordFrom = Effect.fnUntraced(function* (
  { workId, times, minutes, agree }: CallInput<"saveSchedule">,
  agreedTo: Pick<ScheduleRecord, "workflow" | "fromChat">,
) {
  const now = DateTime.formatIso(yield* (yield* AppClock).now);
  const { same, nextAt } = yield* firstTime(workId, times);
  const record: ScheduleRecord = {
    workId,
    times,
    minutes,
    agreed: agree,
    ...agreedTo,
    agreedAt: now,
    first: times.kind === "days" ? null : (same?.first ?? nextAt),
    paused: null,
    // What was due while it was paused is not missed, and nothing from before may start now.
    handledUntil: same !== null && same.paused === null ? same.handledUntil : now,
    zone: same !== null && same.paused === null ? same.zone : yield* (yield* AppClock).zone,
  };
  return record;
});

/** Makes, changes or switches on the schedule of a work, for exactly what the person read. */
export const saveSchedule = Effect.fn("saveSchedule")(function* (input: CallInput<"saveSchedule">) {
  const { workId } = input;
  const save = Effect.gen(function* () {
    const { agree, ...agreedTo } = yield* toAgree(workId);
    if (!Equal.equals(agree, input.agree)) {
      return yield* notNow(
        "The drawing, its goal or a command has changed since you read it, so nothing was switched on.",
        `Read it again, then ${press}.`,
      );
    }
    yield* saveRecord(yield* recordFrom(input, agreedTo));
  });
  yield* (yield* Following).evenUnread(workId)(save);
  yield* (yield* Live).refresh(workId);
  return {};
});

/** Starts nothing any more. Why it was paused before stays: the person has to read that. */
export const pauseSchedule = Effect.fn("pauseSchedule")(function* ({
  workId,
}: CallInput<"pauseSchedule">) {
  const pause = Effect.gen(function* () {
    const record = yield* scheduleOf(workId);
    if (record === null) return yield* notFound("schedule");
    const at = DateTime.formatIso(yield* (yield* AppClock).now);
    if (record.paused !== null) return;
    yield* saveRecord({ ...record, paused: { why: "you", text: "You paused it.", at } });
  });
  yield* (yield* Following).evenUnread(workId)(pause);
  yield* (yield* Live).refresh(workId);
  return {};
});

/** Removes it. A run that it started goes on, with its limit. */
export const removeSchedule = Effect.fn("removeSchedule")(function* ({
  workId,
}: CallInput<"removeSchedule">) {
  yield* (yield* Following).evenUnread(workId)(removeRecord(workId));
  yield* (yield* Live).refresh(workId);
  return {};
});
