// An agent writes the missing words of one step, because the person pressed one button there.
import {
  type AgentId,
  agentNames,
  hasWrittenWords,
  putWrittenWords,
  showSentence,
  type Step,
  type Workflow,
} from "@combraton/drawing";
import type { StepWriting, WorkView } from "@combraton/drawing/views";

import type { ReadyAgent } from "../host.ts";
import type { Drawing } from "./bring-together.ts";

type Of = Pick<WorkView, "drawnBy">;

/** What there is to say of it at its step. */
export type WritingNow =
  /** The agent is at it. */
  | { readonly state: "writing"; readonly agent: AgentId }
  /** Its words are in the step, and the person has not said yet whether they stay. */
  | { readonly state: "written"; readonly agent: AgentId; readonly words: WrittenWords }
  /** The person wrote at the same place meanwhile, and theirs stand there. */
  | { readonly state: "twice"; readonly agent: AgentId; readonly words: WrittenWords }
  | { readonly state: "failed"; readonly agent: AgentId; readonly why: string };

/** A step before an agent wrote into it and after. */
type WrittenWords = Required<Pick<StepWriting, "before" | "after">>;

/** How far the writing at this step is, or `null` when there is nothing to say of it. */
export function writingAt({ drawnBy }: Of, step: Step): WritingNow | null {
  if (!drawnBy?.mends || drawnBy.mends.stepId !== step.id) return null;
  const { agent, isDrawing, mends } = drawnBy;
  if (isDrawing) return { state: "writing", agent };
  if (mends.trouble !== undefined) return { state: "failed", agent, why: mends.trouble };
  const { before, after, isIn } = mends;
  if (after === undefined) return null;
  const words = { before, after };
  // Once the person has changed them, or has taken them, there is nothing to decide.
  if (hasWrittenWords(step, words)) return isIn ? { state: "written", agent, words } : null;
  return isIn ? null : { state: "twice", agent, words };
}

/** The step that an agent writes now, or `null`. */
export const stepBeingWritten = ({ drawnBy }: Of): Step | null =>
  drawnBy?.isDrawing && drawnBy.mends ? drawnBy.mends.before : null;

/** How a sentence names a step. */
export const stepWords = ({ name }: Step): string =>
  name.trim() === "" ? "a step without a name" : `“${showSentence(name)}”`;

/** Why nothing else can be asked of an agent, or run, while one is at this drawing. `null` when none is. */
export function whyBusy({ drawnBy }: Of): string | null {
  if (!drawnBy?.isDrawing) return null;
  const step = stepBeingWritten({ drawnBy });
  return `${agentNames[drawnBy.agent]} ${step === null ? "draws" : `writes ${stepWords(step)}`}`;
}

/** The agent that the server would ask: the one that drew here last, or the first that is ready. */
export function whoWrites({ drawnBy }: Of, agents: readonly ReadyAgent[]): AgentId | null {
  const last = agents.find(({ agent }) => agent === drawnBy?.agent);
  return (last ?? agents[0])?.agent ?? null;
}

const inWorkflow = (now: Drawing, change: (workflow: Workflow) => Workflow): Drawing => ({
  ...now,
  workflow: change(now.workflow),
});

/** The drawing with the words of the agent in its step. */
export const takeWords = (now: Drawing, words: WrittenWords): Drawing =>
  inWorkflow(now, (workflow) => putWrittenWords(workflow, words));

/** The drawing with what stood there before, as long as nobody has changed the words since. */
export function takeWordsBack(now: Drawing, { before, after }: WrittenWords): Drawing {
  const step = now.workflow.steps.find(({ id }) => id === after.id);
  if (step === undefined || !hasWrittenWords(step, { before, after })) return now;
  return inWorkflow(now, (workflow) => putWrittenWords(workflow, { before: after, after: before }));
}
