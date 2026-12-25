// The ready answers of a question as they are shown, whether a drawing asks or an agent.
import { givesUp, offeredWords, showCommand, stepsAfter } from "@combraton/drawing";
import type { OfferedAnswer, OpenRequest, RunView } from "@combraton/drawing/views";

/** A question of the drawing, or one of an agent. */
export type Question = Extract<OpenRequest, { readonly kind: "question" | "agentQuestion" }>;

/** One ready answer, with what stands beside its words. */
export interface ShownAnswer {
  readonly words: string;
  /** The agent would take this one. No drawing says that of its answers. */
  readonly isSuggested: boolean;
  readonly endsWork: boolean;
  /** What the agent says about it. */
  readonly about: string;
  /**
   * The one that stands out. Of an agent only what it suggests, or it would look suggested. Of a
   * drawing the first, unless that ends the work.
   */
  readonly isMain: boolean;
}

/** The answers that an agent offers. */
export function agentAnswers(answers: readonly OfferedAnswer[]): readonly ShownAnswer[] {
  const main = answers.findIndex(({ say }) => offeredWords(say).isSuggested);
  return answers.map(({ say, about = "" }, index) => ({
    ...offeredWords(say),
    endsWork: false,
    about: showCommand(about).trim(),
    isMain: index === main,
  }));
}

/** The answers of any question, or `null` for one that is answered only in the chat. */
export function shownAnswers(request: Question): readonly ShownAnswer[] | null {
  if (request.kind === "agentQuestion") {
    return request.answers === undefined ? null : agentAnswers(request.answers);
  }
  return request.answers.map((one, index) => {
    const endsWork = givesUp(request.answers, one);
    return {
      words: one.say,
      isSuggested: false,
      endsWork,
      about: "",
      isMain: index === 0 && !endsWork,
    };
  });
}

/** Why it is asked, where the app knows it, and what happens while nobody answers. */
export interface Meanwhile {
  readonly why: string | null;
  readonly wait: string;
}

/** While an agent waits. Why it asks is not known: it gives no reason. */
export const stepWaits = (othersWork: boolean): Meanwhile => ({
  why: null,
  wait: othersWork
    ? "This step waits. Other steps go on working."
    : "This step waits, and no other step is working.",
});

/** What is true of a request that waits. */
export function meanwhileOf(
  { workflow, steps }: Pick<RunView, "workflow" | "steps">,
  { kind, stepId }: Pick<OpenRequest, "kind" | "stepId">,
): Meanwhile {
  if (kind === "question") {
    const why = "The workflow asks you here.";
    return stepsAfter(workflow, stepId).size > 0
      ? { why, wait: "The steps after this one do not start until you answer." }
      : { why, wait: "The run does not end until you answer." };
  }
  return stepWaits(steps.some((one) => one.stepId !== stepId && one.state === "working"));
}
