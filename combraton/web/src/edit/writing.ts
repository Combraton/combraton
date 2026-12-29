// An agent writes the missing words of one step, because the person pressed one button there.
import {
  type AgentId,
  agentNames,
  putWrittenWords,
  showSentence,
  type Step,
  takeWrittenWords,
  wordsNotIn,
  wordsWritten,
  type Workflow,
  type WrittenField,
  type WrittenStep,
} from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";

import type { ReadyAgent } from "../host.ts";
import type { Drawing } from "./bring-together.ts";

type Of = Pick<WorkView, "drawnBy">;

/** What there is to say of it at its step. */
export type WritingNow =
  /** The agent is at it. */
  | { readonly state: "writing"; readonly agent: AgentId }
  /** All its words are in the step, and the person has not said yet whether they stay. */
  | (Words & { readonly state: "written" })
  /** The person wrote in these fields meanwhile, and theirs stand there. The others have its words. */
  | (Words & { readonly state: "twice" })
  | { readonly state: "failed"; readonly agent: AgentId; readonly why: string };

interface Words {
  readonly agent: AgentId;
  readonly words: WrittenStep;
  /** The fields that this is about. */
  readonly fields: readonly WrittenField[];
}

/** How far the writing at this step is, or `null` when there is nothing to say of it. */
export function writingAt({ drawnBy }: Of, step: Step): WritingNow | null {
  if (!drawnBy?.mends || drawnBy.mends.stepId !== step.id) return null;
  const { agent, isDrawing, mends } = drawnBy;
  if (isDrawing) return { state: "writing", agent };
  if (mends.trouble !== undefined) return { state: "failed", agent, why: mends.trouble };
  const { before, after, isIn } = mends;
  if (after === undefined) return null;
  const words = { before, after };
  const fields = wordsNotIn(step, words);
  // Once the person has changed them, or has taken them, there is nothing to decide.
  if (isIn) {
    const all = wordsWritten(words);
    return fields.length === 0 ? { state: "written", agent, words, fields: all } : null;
  }
  return fields.length === 0 ? null : { state: "twice", agent, words, fields };
}

/** What "Stop" and a decision tell the server: which agent they are about, as this page shows it. */
export const aboutAgent = ({ workId, drawnBy }: Pick<WorkView, "workId" | "drawnBy">) => ({
  workId,
  ...(drawnBy && { seen: { startedAt: drawnBy.startedAt, isDrawing: drawnBy.isDrawing } }),
});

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

/** The drawing with all the words of the agent in its step. */
export const takeWords = (now: Drawing, words: WrittenStep): Drawing =>
  inWorkflow(now, (workflow) => takeWrittenWords(workflow, words));

/** The drawing with what stood there before. A field that somebody has changed since stays. */
export const takeWordsBack = (now: Drawing, { before, after }: WrittenStep): Drawing =>
  inWorkflow(now, (workflow) => putWrittenWords(workflow, { before: after, after: before }));
