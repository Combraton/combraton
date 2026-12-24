// The rules about what a step and a blank must say.
import { blanksIn, blanksOfStep, fillText } from "../blanks.ts";
import { askBefore, giveNumber } from "../mend.ts";
import { riskyCommand } from "../risky-command.ts";
import { tellsRisk } from "../risky-order.ts";
import { called, quoted } from "../words.ts";
import type { Step } from "../workflow.ts";
import { at, type Rule } from "./rule.ts";

const isEmpty = (text: string) => text.trim() === "";

/** 1. Every step is complete. */
export const complete: Rule = {
  number: 1,
  sentence: "Every step has an id, a name, a kind, and a clear brief, command or question.",
  check: ({ name, steps }) => {
    const missing = (step: Step, what: string, text: string) =>
      isEmpty(text) ? [at(step, `${called(step, steps)} has no ${what}.`)] : [];
    const task = (step: Step) => {
      if (step.kind === "check") return missing(step, "command", step.command);
      if (step.kind === "question") return missing(step, "question", step.question);
      return missing(step, "brief", step.brief);
    };
    return [
      ...(isEmpty(name) ? [{ stepId: null, text: "The drawing has no name." }] : []),
      ...steps.flatMap((step) => [
        ...missing(step, "id", step.id),
        ...missing(step, "name", step.name),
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
        ? [at(step, `${called(step, steps)} has the same id as another step: ${quoted(step.id)}.`)]
        : []),
      ...(!isEmpty(step.name) && isSecond(index, ({ name }) => name.trim().toLowerCase())
        ? [at(step, `Two steps are called ${quoted(step.name)}.`, () => giveNumber(workflow, step))]
        : []),
    ]);
  },
};

/** 10. A question lets the person choose. */
export const realQuestions: Rule = {
  number: 10,
  sentence:
    'A question has at least two answers. "then" is "continue" or "end". At least one answer continues, unless the question is the last step. The person can always send the work back with a note, so do not add an answer for that.',
  check: ({ steps }) =>
    steps.flatMap((step) => {
      if (step.kind !== "question") return [];
      const name = called(step, steps);
      const isLast = !steps.some((other) => other.after.includes(step.id));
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
    'Write a blank as {{id}}. Every blank you use is listed in "blanks". List no blank you do not use.',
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
    return [
      ...unknown(inFrame).map((blank) => ({
        stepId: null,
        text: `The drawing uses the blank ${blank}, but does not list it.`,
      })),
      ...steps.flatMap((step) =>
        unknown(blanksOfStep(step)).map((blank) =>
          at(
            step,
            `${called(step, steps)} uses the blank ${blank}, but the drawing does not list it.`,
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
  sentence: "At most 12 steps. Use as few as the goal needs.",
  check: ({ steps }) =>
    steps.length > 12
      ? [
          {
            stepId: steps[12]?.id ?? null,
            text: `There are ${steps.length} steps. At most 12 fit.`,
          },
        ]
      : [],
};

/** 13. Nothing is published, deployed or deleted before the person said yes. */
export const askBeforeRisk: Rule = {
  number: 13,
  sentence:
    "A command that publishes, deploys or deletes comes straight after a question to the person. So does an agent step whose brief tells the agent to publish, deploy, push or delete something outside the project folder.",
  check: (workflow) => {
    const { steps, blanks } = workflow;
    const examples = Object.fromEntries(blanks.map(({ id, example }) => [id, example]));
    const isQuestion = (id: string) =>
      steps.some((step) => step.id === id && step.kind === "question");
    const risk = (step: Step) => {
      if (step.kind === "question") return null;
      if (step.kind === "check") {
        return riskyCommand(fillText(step.command, examples))
          ? "can publish, deploy or delete something"
          : null;
      }
      return tellsRisk(`${step.name}\n${step.brief}`)
        ? "tells an agent to publish, deploy, push or delete something"
        : null;
    };
    return steps.flatMap((step) => {
      const what = risk(step);
      if (what === null || (step.after.length > 0 && step.after.every(isQuestion))) return [];
      const text = `${called(step, steps)} ${what}, so a question to you must come right before it.`;
      return [at(step, text, () => askBefore(workflow, step))];
    });
  },
};
