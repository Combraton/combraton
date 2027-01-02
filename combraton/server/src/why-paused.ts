// Whether a schedule still runs what the person said yes to, and in one sentence what is different.
import { fillBlanks } from "@combraton/drawing";
import type { WhyPaused } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { agreementOf, changedBack, drawingSaid, setupChanges } from "./agreement.ts";
import { goalOf } from "./goal.ts";
import { asInRun } from "./new-run.ts";
import { savedSetup } from "./project-setup.ts";
import { Projects } from "./projects.ts";
import type { WorkRecord } from "./records.ts";
import type { ScheduleRecord } from "./schedule-records.ts";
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
  // In a drawing of a chat the goal is what the chat says, and new words there pause nothing.
  const { goal = goalOf(work) } = agreed.agreed;
  const isOther = work.origin.kind !== "chat" && goalOf(work) !== goal;
  const ofGoal = isOther ? ["The goal has changed."] : [];
  if (Equal.equals(now, agreed.workflow)) return ofGoal[0] ?? changedBack;
  const { short } = drawingSaid(agreed.workflow, now);
  const ofDrawing = short.length > 0 ? short : ["The words of the drawing have changed."];
  const said = [...ofDrawing, ...ofGoal].join(" ");
  const runs = yield* (yield* Store).runsOf(work.workId);
  const run = runs.findLast(
    ({ seen, plan }) =>
      seen.followed !== undefined && Equal.equals(plan.workflow, asInRun(plan, now)),
  );
  return run === undefined ? said : `${said} It was changed in run ${numberOf(run, runs)}.`;
});

/** What is not as the person agreed, or `null`. */
const whatChanged = Effect.fnUntraced(function* (record: ScheduleRecord, work: WorkRecord) {
  const setup = yield* savedSetup(work.projectId);
  const { agreed, workflow } = record;
  // Of a project that is gone, the start says it, with what helps.
  const folder = (yield* (yield* Projects).folderOf(work.projectId)) ?? agreed.folder;
  // The goal is kept as it was at the yes, so new words in the chat pause nothing.
  const now = agreementOf({ ...agreed, version: work.version, folder, workflow, setup });
  const said = setupChanges(agreed, now);
  const pause = (why: WhyPaused, texts: readonly string[]): Pause => ({
    why,
    text: texts.join(" "),
  });
  if (work.version !== agreed.version) {
    return pause("drawingChanged", [yield* drawingChanged(work, record), ...said]);
  }
  return said.length === 0 ? null : pause("folderSetupChanged", said);
});

/** Why this schedule must not start anything now, or `null` when all is as the person agreed. */
export const whyPaused = Effect.fn("whyPaused")(function* (record: ScheduleRecord) {
  const work = yield* (yield* Store).work(record.workId);
  // The person reads it when they have taken the work out again.
  const archived: Pause = { why: "archived", text: "This work was put in the archive." };
  return work.archived ? archived : yield* whatChanged(record, work);
});

const sinceYourYes: Partial<Record<WhyPaused, string>> = {
  drawingChanged: "The workflow has changed since your yes:",
  folderSetupChanged: "The setup of its folder has changed since your yes:",
};

/**
 * Why a paused schedule is paused, as it is true now. It can change more meanwhile, and the person reads
 * this before the next yes. What paused it at first stays: a pause by hand is still one.
 */
export const stillPaused = Effect.fn("stillPaused")(function* (
  record: ScheduleRecord,
  paused: NonNullable<ScheduleRecord["paused"]>,
) {
  const work = yield* (yield* Store).work(record.workId);
  const changed = yield* whatChanged(record, work);
  const { why, text, at, first = text } = paused;
  if (sinceYourYes[why] !== undefined) {
    const back = { why, text: "The setup of its folder was changed, and changed back." };
    return { ...(changed ?? back), at };
  }
  if (changed === null) return { why, text: first, at };
  return { why, text: `${first} ${sinceYourYes[changed.why]} ${changed.text}`, at, first };
});
