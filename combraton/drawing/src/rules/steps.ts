// The rules about what a step and a blank must say.
import { blanksIn, blanksOfStep, notBlanksIn } from "../blanks.ts";
import { isChatCard } from "../chat-card.ts";
import { giveNumber } from "../mend.ts";
import { asSentence, called, quoted } from "../words.ts";
import { MOST_STEPS, type Step } from "../workflow.ts";
import { at, type Rule } from "./rule.ts";

const isEmpty = (text: string) => text.trim() === "";

/** 1. Every step is complete. */
export const complete: Rule = {
  number: 1,
  sentence: "Every step has an id, a name, a kind, and a clear brief, command or question.",
  check: (workflow) => {
    const { name, steps } = workflow;
    const lacks = (step: Step, text: string, says: string) =>
      isEmpty(text) ? [at(step, `${called(step, workflow)} ${says}.`)] : [];
    const task = (step: Step) => {
      if (step.kind === "check") return lacks(step, step.command, "has no command");
      if (step.kind === "question") return lacks(step, step.question, "has no question");
      return lacks(step, step.brief, "does not say what the agent should do");
    };
    return [
      ...(isEmpty(name) ? [{ stepId: null, text: "The drawing has no name." }] : []),
      ...steps.flatMap((step) => [
        ...lacks(step, step.id, "has no id"),
        ...lacks(step, step.name, "has no name"),
        ...task(step),
      ]),
    ];
  },
};

/** 2. Names are unique. */
export const unique: Rule = {
  number: 2,
  sentence: "Ids and names are unique.",
  check: (workflow) => {
    const { steps } = workflow;
    const isSecond = (index: number, key: (step: Step) => string) =>
      steps.slice(0, index).some((earlier) => key(earlier) === key(steps[index] ?? earlier));
    return steps.flatMap((step, index) => [
      ...(!isEmpty(step.id) && isSecond(index, ({ id }) => id)
        ? [
            at(
              step,
              `${called(step, workflow)} has the same id as another step: ${quoted(step.id)}.`,
            ),
          ]
        : []),
      ...(!isEmpty(step.name) && isSecond(index, ({ name }) => name.trim().toLowerCase())
        ? [
            at(step, asSentence(`Two steps are called ${quoted(step.name)}`), () =>
              giveNumber(workflow, step),
            ),
          ]
        : []),
    ]);
  },
};

/** 10. A question lets the person choose. */
export const realQuestions: Rule = {
  number: 10,
  sentence:
    'A question has at least two answers. "then" is "continue" or "end". At least one answer continues, unless the question is the last step. There "continue" keeps the work and "end" gives it up. The person can always send the work back with a note, so do not add an answer for that.',
  check: (workflow) =>
    workflow.steps.flatMap((step) => {
      if (step.kind !== "question") return [];
      const name = called(step, workflow);
      const isLast = !workflow.steps.some((other) => other.after.includes(step.id));
      return [
        ...(step.answers.length < 2 ? [at(step, `${name} needs at least two answers.`)] : []),
        ...(step.answers.some(({ say }) => isEmpty(say))
          ? [at(step, `${name} has an answer without words.`)]
          : []),
        ...(isLast || step.answers.some(({ then }) => then === "continue")
          ? []
          : [at(step, `${name} has no answer that lets the work go on.`)]),
      ];
    }),
};

/** 11. Every blank is listed, and every listed blank is used. */
export const blanksFit: Rule = {
  number: 11,
  sentence:
    'Write a blank as {{id}}, with an id of letters, numbers, "_" or "-". Every blank you use is listed in "blanks". List no blank you do not use.',
  check: (workflow) => {
    const { blanks, steps } = workflow;
    const listed = new Set(blanks.map(({ id }) => id));
    const inFrame = blanksIn(`${workflow.name} ${workflow.summary} ${workflow.useWhen}`);
    const used = new Set([...inFrame, ...steps.flatMap((step) => [...blanksOfStep(step)])]);
    const without = (index: number) => ({
      ...workflow,
      blanks: blanks.filter((_, other) => other !== index),
    });
    const unknown = (ids: Iterable<string>) =>
      [...new Set(ids)].filter((id) => !listed.has(id)).map((id) => quoted(`{{${id}}}`));
    const taskOf = (step: Step) => {
      if (step.kind === "check") return "";
      return step.kind === "question" ? step.question : step.brief;
    };
    return [
      ...steps.flatMap((step) =>
        [...new Set(notBlanksIn(taskOf(step)))].map((odd) =>
          at(
            step,
            `${called(step, workflow)} has ${quoted(odd)} in its text, but that is no blank. The name of a blank is one word.`,
          ),
        ),
      ),
      ...unknown(inFrame).map((blank) => ({
        stepId: null,
        text: `The drawing uses the blank ${blank}, but does not list it.`,
      })),
      ...steps.flatMap((step) =>
        unknown(blanksOfStep(step)).map((blank) =>
          at(
            step,
            `${called(step, workflow)} uses the blank ${blank}, but the drawing does not list it.`,
          ),
        ),
      ),
      ...blanks.flatMap(({ id }, index) => {
        const twice = blanks.slice(0, index).some((earlier) => earlier.id === id);
        if (used.has(id) && !twice) return [];
        const text = `The blank ${quoted(id)} is listed ${twice ? "twice" : "but never used"}.`;
        return [{ stepId: null, text, mends: [() => without(index)] }];
      }),
    ];
  },
};

/** 12. A drawing stays small enough to understand. */
export const fewSteps: Rule = {
  number: 12,
  sentence: `At most ${MOST_STEPS} steps. Use as few as the goal needs.`,
  check: ({ steps }) => {
    // The app puts the card of a chat in front of a drawing that may be full already.
    const card = steps.find(isChatCard);
    const counted = steps.filter((step) => step !== card);
    if (counted.length <= MOST_STEPS) return [];
    const text = `There are ${counted.length} steps. At most ${MOST_STEPS} fit.`;
    return [{ stepId: counted[MOST_STEPS]?.id ?? null, text }];
  },
};
