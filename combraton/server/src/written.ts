// What the person typed for a work before a run of it starts: all of it in its order, or `null`.
import type { Step, Workflow } from "@combraton/drawing";
import * as Effect from "effect/Effect";

import { Chats } from "./chats.ts";
import { saidInRun } from "./persons-words.ts";
import type { WorkRecord, Written } from "./records.ts";
import { eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";

type Filled = Pick<WorkRecord, "workflow" | "values">;
type Work = Filled & Pick<WorkRecord, "goal" | "written">;

/** The answers in the blanks of a drawing. The first one is the goal when they typed no other. */
const answersIn = ({ goal, workflow, values }: Omit<Work, "written">): readonly Written[] =>
  (workflow?.blanks ?? []).flatMap(({ id, ask }, place) => {
    const text = (values[id] ?? "").trim();
    if (text === "") return [];
    return [{ blank: id, text, ...(goal === "" && place === 0 ? {} : { asked: ask }) }];
  });

/** The goal, and the blanks of a template that were filled on the start page. */
export const writtenAtStart = (work: Omit<Work, "written">): readonly Written[] => [
  ...(work.goal === "" ? [] : [{ text: work.goal }]),
  ...answersIn(work),
];

const textsOf = (step: Step): readonly string[] => {
  if (step.kind === "check") return [step.command];
  if (step.kind === "question") return [step.question, ...step.answers.map(({ say }) => say)];
  return [step.brief, step.gives];
};

/** Whether a text stands in a drawing now that was not in the same place before. */
const hasNewText = (before: Workflow | null, after: Workflow) => {
  const textsBefore = new Map(before?.steps.map((step) => [step.id, textsOf(step)]));
  const asksBefore = before?.blanks.map(({ ask }) => ask) ?? [];
  return (
    after.blanks.some(({ ask }) => !asksBefore.includes(ask)) ||
    after.steps.some((step) =>
      textsOf(step).some((text) => text.trim() !== "" && !textsBefore.get(step.id)?.includes(text)),
    )
  );
};

/**
 * The same after an edit by hand. An answer that is new is the latest that they wrote. Whose words a
 * changed text in a step is, nobody can tell, and it can take back the goal. So then nothing is known.
 */
export function writtenAfter(
  work: Work,
  after: Filled & { readonly workflow: Workflow },
): readonly Written[] | null {
  if (work.written === null || hasNewText(work.workflow, after.workflow)) return null;
  const answers = answersIn({ ...after, goal: work.goal });
  const blanks = after.workflow.blanks.map(({ id }) => id);
  const isSame = (one: Written) =>
    answers.some(({ blank, text }) => blank === one.blank && text === one.text);
  // An agent can take a blank out of the drawing. What was typed there was written all the same.
  const stay = work.written.filter(
    (one) => one.blank === undefined || !blanks.includes(one.blank) || isSame(one),
  );
  return [...stay, ...answers.filter((one) => !stay.some(({ blank }) => blank === one.blank))];
}

/**
 * What the plan of a run that starts now has of it. Nothing when the person wrote for this work somewhere
 * else too: in the chat that it began in, in one of an agent that drew, or in an earlier run.
 */
export const writtenForRun = Effect.fn("writtenForRun")(function* (work: WorkRecord) {
  const { workId, written, startedFromChat } = work;
  const store = yield* Store;
  const chats = yield* Chats;
  // Its steps go on from what the person wrote in that chat, and this list does not have it.
  if (written === null || startedFromChat !== null) return {};
  for (const chatId of yield* store.chatsOf(workId)) {
    if (yield* chats.personWrote(chatId)) return {};
  }
  for (const run of yield* store.runsOf(workId)) {
    const said = saidInRun(run, yield* eventsOf(run));
    if (said === null || said.some(({ asked }) => asked === undefined)) return {};
  }
  return { wroteBefore: written };
});
