// The steps of a run as the row over a chat names them, and which of them a chat belongs to.
import { agentNames, isWriter, type Step, stepsAfter } from "@combraton/drawing";
import type { RunLog, RunView, WorkView } from "@combraton/drawing/views";

import { pathOfStep } from "../drawing/path-word.tsx";

/** One step in the list over a chat. */
export interface StepOption {
  readonly stepId: string;
  /** Its name, who does it, and whether it has no chat. */
  readonly label: string;
  /** The same without the word that it has no chat. */
  readonly name: string;
  /** `null` for a step without a chat, which has its place in the drawing alone. */
  readonly chatId: string | null;
}

/** Who does a step, in one word. */
export function whoDoes(step: Step): string {
  if (step.kind === "check") return "check";
  return step.kind === "question" ? "you" : agentNames[step.agent];
}

/** The path of a step that both paths have. `null` where its name alone says enough. */
export function pathWhereBoth(work: Pick<WorkView, "runs">, run: RunView, stepId: string) {
  const isInAll = work.runs.every(({ workflow }) => workflow.steps.some(({ id }) => id === stepId));
  return isInAll ? pathOfStep({ work, run, stepId }) : null;
}

/** Every step of a run in its order. */
export const stepOptions = (work: Pick<WorkView, "runs">, run: RunView): readonly StepOption[] =>
  run.workflow.steps.map((step) => {
    const chatId = run.steps.find(({ stepId }) => stepId === step.id)?.chatId ?? null;
    const none = step.kind === "check" || step.kind === "question" ? ", no chat" : ", no chat yet";
    const path = pathWhereBoth(work, run, step.id);
    const ofPath = path === null ? "" : ` · ${path}`;
    const name = `${step.name} · ${whoDoes(step)}`;
    const label = `${name}${chatId === null ? none : ""}${ofPath}`;
    return { stepId: step.id, label, name: `${name}${ofPath}`, chatId };
  });

/** The run and the step that a chat belongs to: where it worked, and not where it was taken over. */
export function placeOfChat(work: WorkView, chatId: string) {
  const places = work.runs.flatMap((run) =>
    run.steps
      .filter((step) => step.chatId === chatId)
      .map(({ stepId, reused }) => ({ run, stepId, reused })),
  );
  return places.find(({ reused }) => !reused) ?? places[0] ?? null;
}

/** The run and the step of a chat in which an earlier try worked. A step names only its newest chat. */
export function earlierTryOf(
  logs: readonly (Pick<RunLog, "chats"> & { readonly runId: string })[],
  chatId: string,
) {
  for (const { runId, chats } of logs) {
    const found = chats.find((chat) => chat.chatId === chatId);
    if (found) return { runId, stepId: found.stepId };
  }
  return null;
}

/**
 * How another plan is tried: from the end of the last step before the first one that changes files.
 * Without such a step that has finished, the plan or the build itself is done again. `null` while
 * nothing of it has run.
 */
export function wayToTryAgain({ workflow, steps }: Pick<RunView, "workflow" | "steps">) {
  const agents = workflow.steps.filter(({ kind }) => kind === "agent");
  const builds = agents.find(isWriter);
  const plan = builds && agents.findLast(({ id }) => stepsAfter(workflow, id).has(builds.id));
  const step = plan ?? builds ?? agents.at(-1);
  const state = steps.find(({ stepId }) => stepId === step?.id)?.state;
  if (step === undefined || state === undefined) return null;
  if (step === plan && state === "done") return { step, kind: "branch" } as const;
  const isOver = state === "done" || state === "failed" || state === "stopped";
  return isOver ? ({ step, kind: "redo" } as const) : null;
}
