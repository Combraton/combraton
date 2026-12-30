// An agent writes the missing words of one step. What a work becomes with that, without saving it.
import {
  agentNames,
  type CheckResult,
  checkWorkflow,
  fieldsInSentence,
  missingWords,
  putWrittenWords,
  quoted,
  type Step,
  wordsNotIn,
  wordsTwice,
  wordsWritten,
} from "@combraton/drawing";
import type { CallError, StepWriting } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";

import { isOwnStop } from "./ask-to-draw.ts";
import { withAgent, withDrawing, withTrouble } from "./drawn.ts";
import { notNow } from "./errors.ts";
import type { ByAgent, WorkRecord } from "./records.ts";

/** Whether an agent writes one step now. The person can change the drawing meanwhile. */
export const isWritingStep = ({ drawingState, byAgent }: WorkRecord): boolean =>
  drawingState === "drawing" && byAgent?.mends !== undefined;

/** How a sentence names a step. */
export const stepWords = ({ name }: Step): string =>
  name.trim() === "" ? "a step without a name" : quoted(name);

/** The step that an agent may write now, as it is. Refused where nothing is missing in it. */
export const stepToWrite = Effect.fnUntraced(function* ({ workflow }: WorkRecord, stepId: string) {
  const before = workflow?.steps.find(({ id }) => id === stepId);
  if (!workflow || !before) {
    return yield* notNow("This step is not in the drawing any more.", "Look at the drawing again.");
  }
  if (missingWords(checkWorkflow(workflow, "person").problems, stepId).length === 0) {
    return yield* notNow("Nothing is missing in this step any more.", "Look at the step again.");
  }
  return { stepId, before } satisfies StepWriting;
});

// The work after the person has decided on what an agent wrote into a step, or needs it no more.
function withoutWriting(work: WorkRecord): WorkRecord {
  if (work.byAgent?.mends === undefined) return work;
  const { mends: _decided, ...byAgent } = work.byAgent;
  return { ...work, byAgent };
}

// The step into which an agent wrote, as it is now, and what the agent wrote there.
function writtenIn({ byAgent, workflow }: WorkRecord) {
  const { before, after, isIn } = byAgent?.mends ?? {};
  const now = workflow?.steps.find(({ id }) => id === before?.id);
  if (!byAgent || !now || !before || !after) return null;
  return { now, written: { before, after }, isIn, agent: agentNames[byAgent.agent] };
}

/** The work after the person keeps what stands in the step `at` this time. */
export function withDecision(work: WorkRecord, at: string): WorkRecord {
  const waiting = writtenIn(work);
  const next = withoutWriting(work);
  if (waiting?.isIn !== false) return next;
  const { now, written, agent } = waiting;
  if (wordsNotIn(now, written).length === 0) return next;
  // Where the words from before stand again, nobody wrote, and nothing of theirs is kept.
  const own = wordsTwice(now, written);
  const lastChange =
    own.length === 0
      ? `You did not take the words of ${agent} in one step.`
      : `You kept your own words for ${fieldsInSentence(own, stepWords(now))}.`;
  return { ...next, lastChange, lastChanged: { at }, changedByHandAt: at };
}

// Whose words stand in all the fields that the agent wrote: its own, those from before, or a mix.
function wordsOf(work: WorkRecord): "agent" | "before" | "mix" | null {
  const place = writtenIn(work);
  if (place === null) return null;
  const { now, written } = place;
  if (wordsNotIn(now, written).length === 0) return "agent";
  const turned = { before: written.after, after: written.before };
  return wordsNotIn(now, turned).length === 0 ? "before" : "mix";
}

/**
 * What an edit by hand did with the words of an agent, for an edit that has no sentence of its own, such
 * as another name. Without it the draft would go on to say what the agent wrote, or ask whose words stay.
 */
export function wordsDecided(before: WorkRecord, after: WorkRecord): string | null {
  const [was, is] = [wordsOf(before), wordsOf(after)];
  if (was === null || was === is) return null;
  if (is === "before") return "You went back to the words from before in one step.";
  if (is !== "agent") return null;
  return `You took the words of ${writtenIn(after)?.agent} in one step.`;
}

/** The work after an edit. When the person took all the words that waited, there is nothing to decide. */
export const withWordsTaken = (work: WorkRecord): WorkRecord =>
  writtenIn(work)?.isIn === false && wordsOf(work) === "agent" ? withoutWriting(work) : work;

// The person has all of their own words then, and hears at the step why there are no others.
function withNothingWritten(
  work: WorkRecord,
  mends: StepWriting,
  trouble: NonNullable<ByAgent["trouble"]>,
): WorkRecord {
  return {
    ...withAgent(work, { trouble, mends: { ...mends, trouble: trouble.message } }),
    drawingState: "draft",
    lastChange: `Nothing was written for ${stepWords(mends.before)}. ${trouble.message}`,
  };
}

// The words go into the drawing as it is now. In a field where the person wrote too, theirs stay.
function withWords(work: WorkRecord, { stepId, before }: StepWriting, given: CheckResult) {
  const draft: WorkRecord = { ...work, drawingState: "draft" };
  const after = given.workflow?.steps.find(({ id }) => id === stepId);
  const now = work.workflow?.steps.find(({ id }) => id === stepId);
  if (!work.byAgent || !work.workflow || !after || now?.kind !== after.kind) {
    return withoutWriting(draft);
  }
  const agent = agentNames[work.byAgent.agent];
  const twice = wordsTwice(now, { before, after });
  const isIn = twice.length === 0;
  const own = now.name.trim() === "" ? after : now;
  const what = fieldsInSentence(isIn ? wordsWritten({ before, after }) : twice, stepWords(own));
  const next: WorkRecord = {
    ...withAgent(draft, { mends: { stepId, before, after, isIn } }),
    workflow: putWrittenWords(work.workflow, { before, after }),
    lastChange: isIn
      ? `${agent} wrote ${what}, because you asked.`
      : `${agent} and you both wrote ${what}. Say in the step whose words stay.`,
  };
  return next;
}

/** The work whose agent gave up, with a whole drawing or with one step. */
export function withGivenUp(
  work: WorkRecord,
  trouble: Pick<CallError, "message" | "nextAction">,
): WorkRecord {
  const { byAgent } = work;
  if (!byAgent?.mends) return withTrouble(work, trouble);
  const { message, nextAction } = trouble;
  // Their own stop is no news to them. That it was one step stays known: it is no time of a drawing.
  if (isOwnStop(byAgent.agent, trouble)) {
    return { ...withAgent(work, { trouble: { message, nextAction } }), drawingState: "draft" };
  }
  return withNothingWritten(work, byAgent.mends, { message, nextAction });
}

/** The work with what its agent gave: a whole drawing, or the words of one step. */
export function withAnswer(work: WorkRecord, given: CheckResult, isRunning: boolean): WorkRecord {
  const { byAgent } = work;
  if (byAgent === null) return work;
  const { agent, mends } = byAgent;
  if (mends === undefined) return withDrawing(work, agent, given, isRunning);
  if (given.canRun) return withWords(work, mends, given);
  const wrong = given.problems[0]?.text ?? "";
  const message = `${agentNames[agent]} tried 3 times, but its words do not work. ${wrong}`.trim();
  return withNothingWritten(work, mends, { message, nextAction: "Write it yourself." });
}
