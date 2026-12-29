// What a proposal does to a work besides its drawing. An answer of the person never comes under another
// question, and nothing of theirs goes away or stops without a word.
import { quoted, type Workflow } from "@combraton/drawing";
import * as Effect from "effect/Effect";

import type { WorkRecord } from "./records.ts";
import { scheduleOf } from "./schedule-store.ts";
import type { ProposalRecord } from "./store-proposals.ts";
import { isSameDrawing } from "./store.ts";

type Values = Readonly<Record<string, string>>;
type Filled = Pick<WorkRecord, "workflow" | "values">;

const asks = (one: Workflow | null, { id, ask }: Workflow["blanks"][number]) =>
  one?.blanks.some((blank) => blank.id === id && blank.ask === ask) ?? false;

/**
 * The answers after a press. One stays only where its question is the same: under another question it
 * would be something that the person never said. A question that comes back brings its old answer.
 */
export function answersAfter(
  { workflow: now, values }: Filled,
  after: Workflow,
  done: ProposalRecord["done"],
): Values {
  const entries = after.blanks.flatMap((blank) => {
    const old = done !== null && asks(done.before, blank) ? done.values[blank.id] : undefined;
    const value = asks(now, blank) ? values[blank.id] : old;
    return value === undefined ? [] : [[blank.id, value] as const];
  });
  return Object.fromEntries(entries);
}

/** A sentence for each answer of the person that the work has now, and not after the change. */
const lostAnswers = (now: Filled, after: Filled): readonly string[] =>
  (now.workflow?.blanks ?? []).flatMap((blank) => {
    const answer = (now.values[blank.id] ?? "").trim();
    if (answer === "" || asks(after.workflow, blank)) return [];
    return [`Your answer ${quoted(answer)} to ${quoted(blank.ask)} is not kept.`];
  });

const pausesSchedule =
  "This pauses the schedule: nothing starts by the clock until you read the new drawing and switch it on again.";

/**
 * What else a change does to a work, in sentences: the answers that go away, and the schedule that
 * pauses, because the person said yes to another drawing (`why-paused.ts`).
 */
export const besidesDrawing = Effect.fnUntraced(function* (now: WorkRecord, after: WorkRecord) {
  const schedule = yield* scheduleOf(now.workId);
  const isPaused = schedule !== null && schedule.paused === null && !isSameDrawing(now, after);
  return [...lostAnswers(now, after), ...(isPaused ? [pausesSchedule] : [])];
});
