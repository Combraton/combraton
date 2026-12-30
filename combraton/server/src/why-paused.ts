// Whether a schedule still runs what the person said yes to, and in one sentence what is different.
import { describeChange, fillBlanks } from "@combraton/drawing";
import type { AgreedTo, WhyPaused } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { goalOf } from "./goal.ts";
import { asInRun } from "./new-run.ts";
import { folderMoved, savedSetup } from "./project-setup.ts";
import { Projects } from "./projects.ts";
import type { WorkRecord } from "./records.ts";
import type { ScheduleRecord } from "./schedule-records.ts";
import { agreementOf, setupIn } from "./schedule.ts";
import { numberOf } from "./schedule-view.ts";
import { Store } from "./store.ts";

interface Pause {
  readonly why: WhyPaused;
  readonly text: string;
}

/** What is different in the drawing, and in which run it was changed when that is known. */
const drawingChanged = Effect.fnUntraced(function* (work: WorkRecord, agreed: ScheduleRecord) {
  const { workflow, values } = work;
  const now = workflow && fillBlanks(workflow, values);
  if (now === null) return "There is no drawing any more.";
  if (Equal.equals(now, agreed.workflow)) {
    // In a drawing of a chat the goal is what the chat says, and new words there pause nothing.
    const isOther = work.origin.kind !== "chat" && goalOf(work) !== agreed.agreed.goal;
    return isOther ? "The goal has changed." : "The drawing was changed, and changed back.";
  }
  const said = describeChange(agreed.workflow, now) ?? "The words of the drawing have changed.";
  const runs = yield* (yield* Store).runsOf(work.workId);
  const run = runs.findLast(
    ({ seen, plan }) =>
      seen.followed !== undefined && Equal.equals(plan.workflow, asInRun(plan, now)),
  );
  return run === undefined ? said : `${said} It was changed in run ${numberOf(run, runs)}.`;
});

/** What is different in where a new folder comes from and in how it gets ready. */
function setupChanged(agreed: AgreedTo, now: AgreedTo) {
  if (now.folder !== agreed.folder) return folderMoved;
  const command = setupIn(now).prepareCommand;
  if (command === setupIn(agreed).prepareCommand) {
    return "Other ignored files are copied into a new folder now.";
  }
  return command === null
    ? "No command gets a new folder ready any more."
    : `The command that gets a new folder ready is “${command}” now.`;
}

/** Why this schedule must not start anything now, or `null` when all is as the person agreed. */
export const whyPaused = Effect.fn("whyPaused")(function* (record: ScheduleRecord) {
  const work = yield* (yield* Store).work(record.workId);
  const pause = (why: WhyPaused, text: string): Pause => ({ why, text });
  // The person reads it when they have taken the work out again.
  if (work.archived) return pause("archived", "This work was put in the archive.");
  if (work.version !== record.agreed.version) {
    return pause("drawingChanged", yield* drawingChanged(work, record));
  }
  const setup = yield* savedSetup(work.projectId);
  const { agreed, workflow } = record;
  // Of a project that is gone, the start says it, with what helps.
  const folder = (yield* (yield* Projects).folderOf(work.projectId)) ?? agreed.folder;
  // The goal is kept as it was at the yes, so new words in the chat pause nothing.
  const now = agreementOf({ ...agreed, version: work.version, folder, workflow, setup });
  return Equal.equals(now, record.agreed)
    ? null
    : pause("folderSetupChanged", setupChanged(record.agreed, now));
});
