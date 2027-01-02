// The rules that make a drawing easy to read. A person's own drawing may break them.
import { stepsBefore } from "../order.ts";
import { rowsOf, WIDEST_ROW } from "../rows.ts";
import { called, countWords } from "../words.ts";
import { at, type Rule } from "./rule.ts";

/** 14. The summary tells the whole story in a few words. */
export const shortSummary: Rule = {
  number: 14,
  sentence:
    '"summary" tells the whole story in at most 40 words, in the order things happen, in plain words. Say who does what, where the person decides, and what proves the result.',
  check: ({ summary }) => {
    const words = countWords(summary);
    if (words === 0) return [{ stepId: null, text: "The drawing has no summary." }];
    if (words <= 40) return [];
    return [{ stepId: null, text: `The summary has ${words} words. Use at most 40.` }];
  },
};

const technical = /\b(claude|codex|minimax|gemini)\b|[/_]|\.[a-z]\w{1,3}\b/i;

/** 15. The name of a step says in a few plain words what it is for. */
export const plainNames: Rule = {
  number: 15,
  sentence:
    "A step name has 2 to 5 words, starts with a verb, and says what the step achieves for the person. No agent names, file names or technical shorthand.",
  check: (workflow) =>
    workflow.steps
      .filter(({ name }) => name.trim() !== "")
      .flatMap((step) => {
        const name = called(step, workflow);
        const words = countWords(step.name);
        const length = words === 1 ? "only 1 word" : `${words} words`;
        return [
          ...(words < 2 || words > 5 ? [at(step, `${name} has ${length}. Use 2 to 5.`)] : []),
          ...(technical.test(step.name)
            ? [at(step, `${name} names an agent or a file. Say what the step is for.`)]
            : []),
        ];
      }),
};

/** 16. Every arrow can say what is handed on. */
export const saysWhatItGives: Rule = {
  number: 16,
  sentence:
    '"gives" says in 1 to 5 plain words what an agent or review step hands to the next one.',
  check: (workflow) =>
    workflow.steps.flatMap((step) => {
      if (step.kind !== "agent" && step.kind !== "review") return [];
      const words = countWords(step.gives);
      if (words >= 1 && words <= 5) return [];
      return [at(step, `${called(step, workflow)} does not say in 1 to 5 words what it hands on.`)];
    }),
};

/** 17. The drawing fits on a screen. */
export const narrowRows: Rule = {
  number: 17,
  sentence: "At most 3 steps side by side.",
  check: (workflow) => {
    // Steps in a circle never start, so there are no rows to count.
    if ([...stepsBefore(workflow)].some(([id, before]) => before.has(id))) return [];
    return rowsOf(workflow)
      .filter((row) => row.length > WIDEST_ROW)
      .map((row) => ({
        stepId: row[WIDEST_ROW] ?? null,
        text: `${row.length} steps stand side by side. At most ${WIDEST_ROW} fit, so let one wait for another.`,
      }));
  },
};
