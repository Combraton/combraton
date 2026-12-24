// The words a drawing shows, made from what is written in it.
import type { Answer, Loop, Step, Workflow } from "@combraton/drawing";
import type { LoopView } from "@combraton/drawing/views";

/** A text of the drawing with its blanks filled. An empty blank shows its question in brackets. */
export function filled(
  text: string,
  { blanks }: Pick<Workflow, "blanks">,
  values: Readonly<Record<string, string>>,
): string {
  return text.replaceAll(/\{\{(\w+)\}\}/g, (whole, id) => {
    const blank = blanks.find((one) => one.id === id);
    return values[id] || (blank ? `[${blank.ask}]` : whole);
  });
}

/** The first sentence of a brief, which says what an agent is going to do. */
export const firstSentence = (text: string): string =>
  text.trim().match(/^[\s\S]*?[.!?](?=\s|$)/)?.[0] ?? text.trim();

/** A list in words: "a", "a or b", "a, b or c". */
function either(words: readonly string[]): string {
  const last = words.at(-1) ?? "";
  return words.length < 2 ? last : `${words.slice(0, -1).join(", ")} or ${last}`;
}

/** Where a question can lead: which answers go on, and which end the work. */
export function answersSentence(answers: readonly Answer[]): string {
  const of = (then: Answer["then"]) =>
    answers.filter((answer) => answer.then === then).map(({ say }) => say);
  const goOn = of("continue");
  const end = of("end");
  return [
    goOn.length > 0 ? `${either(goOn)} goes on.` : null,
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

/** `now` is what the run says about the loop, and is missing before the first run. */
export function loopWords(from: Step | undefined, loop: Loop, now?: LoopView): LoopWords {
  const why =
    from?.kind === "review"
      ? "Goes back if the review finds problems."
      : "Goes back if the check fails.";
  return {
    why,
    round: now ? `Round ${now.round} of ${now.rounds}` : `At most ${loop.max + 1} rounds`,
    gone: (now?.round ?? 1) > 1,
  };
}
