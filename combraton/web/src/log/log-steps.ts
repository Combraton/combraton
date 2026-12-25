// The steps of a run as the row over a chat names them, and which of them a chat belongs to.
import { agentNames, type Step, stepsAfter, type Workflow } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";

/** One step in the list over a chat. */
export interface StepOption {
  readonly stepId: string;
  /** Its name, who does it, and whether it has no chat. */
  readonly label: string;
  /** `null` for a step without a chat, which has its place in the drawing alone. */
  readonly chatId: string | null;
}

/** Who does a step, in one word. */
export function whoDoes(step: Step): string {
  if (step.kind === "check") return "check";
  return step.kind === "question" ? "you" : agentNames[step.agent];
}

/** Every step of a run in its order. */
export const stepOptions = ({ workflow, steps }: RunView): readonly StepOption[] =>
  workflow.steps.map((step) => {
    const chatId = steps.find(({ stepId }) => stepId === step.id)?.chatId ?? null;
    const none = step.kind === "check" || step.kind === "question" ? ", no chat" : ", no chat yet";
    const label = `${step.name} · ${whoDoes(step)}${chatId === null ? none : ""}`;
    return { stepId: step.id, label, chatId };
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

/** The step from which another plan is tried: the last one before the first that changes files. */
export function stepToTryAgain(workflow: Workflow): string | null {
  const agents = workflow.steps.filter(({ kind }) => kind === "agent");
  const builds = agents.find((step) => step.kind === "agent" && step.files === "changes");
  if (builds === undefined) return agents.at(-1)?.id ?? null;
  const plans = agents.filter(({ id }) => stepsAfter(workflow, id).has(builds.id));
  return (plans.at(-1) ?? builds).id;
}
