// The words a drawing shows, made from what is written in it.
import { type Answer, fillText, type Loop, type Step, type Workflow } from "@combraton/drawing";
import type { LoopView, RunView } from "@combraton/drawing/views";

/** A text of the drawing with its blanks filled. An empty blank shows its question in brackets. */
export function filled(
  text: string,
  { blanks }: Pick<Workflow, "blanks">,
  values: Readonly<Record<string, string>>,
): string {
  const shown = blanks.map(({ id, ask }) => {
    const value = Object.hasOwn(values, id) ? values[id] : undefined;
    return [id, value?.trim() ? value : `[${ask}]`] as const;
  });
  return fillText(text, Object.fromEntries(shown));
}

/**
 * The drawing with the blanks filled in what is shown just as written: the names of the steps, the
 * answers and the words of the arrows. Briefs, commands and questions are filled where they are shown.
 */
export function filledLabels(
  workflow: Workflow,
  values: Readonly<Record<string, string>>,
): Workflow {
  const fill = (text: string) => filled(text, workflow, values);
  const steps = workflow.steps.map((step): Step => {
    const name = fill(step.name);
    if (step.kind === "agent" || step.kind === "review") {
      return { ...step, name, gives: fill(step.gives) };
    }
    if (step.kind !== "question") return { ...step, name };
    const answers = step.answers.map((answer) => ({ ...answer, say: fill(answer.say) }));
    return { ...step, name, answers };
  });
  return { ...workflow, steps };
}

/** The first paragraph of a brief, which says what an agent is going to do, as one line. */
export const firstParagraph = (text: string): string =>
  (text.trim().split(/\n\s*\n/)[0] ?? "").replaceAll(/\s*\n\s*/g, " ");

/** A list in words: "a", "a or b", "a, b or c". */
function either(words: readonly string[]): string {
  const last = words.at(-1) ?? "";
  return words.length < 2 ? last : `${words.slice(0, -1).join(", ")} or ${last}`;
}

/** Where a question can lead: which answers go on, and which end the work. */
export function answersSentence(answers: readonly Answer[]): string {
  // In quotes, because an answer is often a sentence of its own.
  const of = (then: Answer["then"]) =>
    answers.filter((answer) => answer.then === then).map(({ say }) => `"${say}"`);
  const goOn = of("continue");
  const end = of("end");
  return [
    goOn.length > 0 ? `The work goes on with ${either(goOn)}.` : null,
    end.length > 0 ? `${either(end)} ends the work.` : null,
  ]
    .filter((sentence) => sentence !== null)
    .join(" ");
}

/** The words beside the arrow of a loop: why it goes back, and which round it is. */
export interface LoopWords {
  readonly why: string;
  readonly round: string;
  /** It has gone back at least once. */
  readonly gone: boolean;
}

/** What the run counts for a loop, once one of its two steps has started. */
export function loopNow(run: RunView | null, { from, backTo }: Loop): LoopView | undefined {
  const begun = run?.steps.some(
    ({ stepId, state }) => (stepId === from || stepId === backTo) && state !== "waiting",
  );
  return begun ? run?.loops.find((one) => one.from === from && one.backTo === backTo) : undefined;
}

/** `now` is what the run counts for the loop, and is missing until its first round is on. */
export function loopWords(from: Step | undefined, loop: Loop, now?: LoopView): LoopWords {
  const why =
    from?.kind === "review"
      ? "Goes back if the review finds problems."
      : "Goes back if the check fails.";
  return {
    why,
    round: now ? `Round ${now.round} of ${now.rounds}` : `Up to ${loop.max + 1} rounds`,
    gone: (now?.round ?? 1) > 1,
  };
}
