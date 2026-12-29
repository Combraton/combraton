// An agent writes the missing words of one step. What a work becomes with that, without saving it.
import {
  agentNames,
  type CheckResult,
  checkWorkflow,
  isWrittenTwice,
  missingWords,
  putWrittenWords,
  quoted,
  type Step,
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

const taskWords: Readonly<Record<Step["kind"], (name: string) => string>> = {
  agent: (name) => `wrote what ${name} is told`,
  review: (name) => `wrote what ${name} is told`,
  check: (name) => `wrote the command of ${name}`,
  question: (name) => `wrote what ${name} asks`,
};

/** The work after the person has decided on what an agent wrote into a step, or needs it no more. */
export function withoutWriting(work: WorkRecord): WorkRecord {
  if (work.byAgent?.mends === undefined) return work;
  const { mends: _decided, ...byAgent } = work.byAgent;
  return { ...work, byAgent };
}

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

// The words go into the drawing as it is now. Where the person wrote at the same place, theirs stay.
function withWords(work: WorkRecord, { stepId, before }: StepWriting, given: CheckResult) {
  const draft: WorkRecord = { ...work, drawingState: "draft" };
  const after = given.workflow?.steps.find(({ id }) => id === stepId);
  const now = work.workflow?.steps.find(({ id }) => id === stepId);
  if (!work.byAgent || !work.workflow || !after || now?.kind !== after.kind) {
    return withoutWriting(draft);
  }
  const wrote = `${agentNames[work.byAgent.agent]} ${taskWords[after.kind](stepWords(after))}`;
  const isIn = !isWrittenTwice(now, { before, after });
  const next: WorkRecord = {
    ...withAgent(draft, { mends: { stepId, before, after, isIn } }),
    workflow: isIn ? putWrittenWords(work.workflow, { before, after }) : work.workflow,
    lastChange: isIn
      ? `${wrote}, because you asked.`
      : `${wrote}, and so did you. Say in the step which one stays.`,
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
