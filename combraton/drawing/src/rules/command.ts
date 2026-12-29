// The rule that nothing is hidden. A person reads a drawing before it runs, so it must show all it does.
import { replaceStep } from "../mend.ts";
import { linesOf } from "../signs.ts";
import { placeAt, unseenIn, withoutUnseen } from "../unseen.ts";
import { called } from "../words.ts";
import type { Step, Workflow } from "../workflow.ts";
import { at, type Finding, type Mend, type Rule } from "./rule.ts";

const MOST_SPACES = 8;
// What stands before the first sign of a line only moves it to the right, as in Python.
const MOST_AT_THE_START = 80;
const spaces = new RegExp(`[ \\t]{${MOST_SPACES + 1},}`, "g");
// Eight empty lines are nine line breaks in a row.
const emptyLines = /\n(?:[ \t]*\n){9}/;

const wideGapIn = (whole: string): string | null => {
  // After the last sign there is nothing that could be missed.
  const command = whole.trimEnd();
  for (const { 0: gap, index } of command.matchAll(spaces)) {
    const startsLine = index === 0 || command[index - 1] === "\n";
    if (startsLine && gap.length <= MOST_AT_THE_START) continue;
    return `${gap.length} spaces in a row in its command ${placeAt(command, index)}`;
  }
  const index = command.search(emptyLines);
  if (index === -1) return null;
  return `more than 8 empty lines in a row in its command ${placeAt(command, index)}`;
};

/** One text of a step or of the drawing, and how to put another one in its place. */
interface Place<Whole> {
  readonly what: string;
  readonly text: string;
  readonly put: (text: string) => Whole;
  readonly isCommand?: boolean;
}

const signIn = <Whole>(whose: string, { what, text, put, isCommand }: Place<Whole>) => {
  const kind = { anySpace: isCommand !== true };
  const unseen = unseenIn(text, kind);
  if (unseen === null) return [];
  const told = `${whose} has a sign in ${what} that nobody can see: ${unseen.where}. ${unseen.instead}`;
  return [{ text: told, mended: () => put(withoutUnseen(text, kind)) }];
};

const placesIn = (step: Step): readonly Place<Step>[] => {
  const name = {
    what: "its name",
    text: step.name,
    put: (text: string) => ({ ...step, name: text }),
  };
  switch (step.kind) {
    case "check": {
      const put = (command: string) => ({ ...step, command });
      return [name, { what: "its command", text: step.command, put, isCommand: true }];
    }
    case "question": {
      const put = (question: string) => ({ ...step, question });
      const answers = step.answers.map((answer) => ({
        what: "an answer",
        text: answer.say,
        put: (say: string) => ({
          ...step,
          answers: step.answers.map((other) => (other === answer ? { ...answer, say } : other)),
        }),
      }));
      return [name, { what: "its question", text: step.question, put }, ...answers];
    }
    case "agent":
    case "review":
      return [
        name,
        { what: "what it is told", text: step.brief, put: (brief) => ({ ...step, brief }) },
        { what: "what it hands on", text: step.gives, put: (gives) => ({ ...step, gives }) },
      ];
  }
};

const placesOfDrawing = (drawing: Workflow): readonly Place<Workflow>[] => {
  const { name, summary, useWhen, blanks } = drawing;
  const ofBlanks = blanks.flatMap((blank): readonly Place<Workflow>[] => {
    const put = (changed: typeof blank) => ({
      ...drawing,
      blanks: blanks.map((other) => (other === blank ? changed : other)),
    });
    const { id, ask, example } = blank;
    return [
      { what: `the question for “${id}”`, text: ask, put: (text) => put({ ...blank, ask: text }) },
      {
        what: `the example for “${id}”`,
        text: example,
        put: (text) => put({ ...blank, example: text }),
      },
    ];
  });
  return [
    { what: "its name", text: name, put: (text) => ({ ...drawing, name: text }) },
    { what: "its summary", text: summary, put: (text) => ({ ...drawing, summary: text }) },
    {
      what: "the text about when to use it",
      text: useWhen,
      put: (text) => ({ ...drawing, useWhen: text }),
    },
    ...ofBlanks,
  ];
};

const inStep = (workflow: Workflow, step: Step): readonly Finding[] => {
  const name = called(step, workflow.steps);
  const signs = placesIn(step).flatMap((place) => signIn(name, place));
  const found = signs.map(({ text, mended }) =>
    at(step, text, () => replaceStep(workflow, step, mended())),
  );
  // A sign that nobody can see comes first. The gap is told when that is gone.
  if (step.kind !== "check" || unseenIn(step.command, { anySpace: false }) !== null) return found;
  const gap = wideGapIn(step.command);
  if (gap === null) return found;
  const told = `${name} has ${gap}, and what comes after them is easy to miss. Leave at most 8.`;
  return [...found, at(step, told)];
};

// Names and answers are quoted inside our own sentences and receipts, so each stands on one line. A
// break in one hides nothing, so a person is only told, and "Fix" makes one space of it.
const onOneLine = ["its name", "an answer"];

const breakIn = <Whole>(whose: string, { what, text, put }: Place<Whole>) => {
  const lines = linesOf(text);
  if (!onOneLine.includes(what) || lines.length === 1) return [];
  const told = `${whose} has a line break in ${what}. Write it on one line.`;
  const joined = lines.map((line) => line.trim()).filter(Boolean);
  return [{ text: told, mended: () => put(joined.join(" ")) }];
};

const hint = (stepId: string | null, text: string, mend: Mend): Finding => {
  return { stepId, text, isHint: true, mends: [mend] };
};

const brokenLines = (workflow: Workflow): readonly Finding[] => [
  ...placesOfDrawing(workflow)
    .flatMap((place) => breakIn("The drawing", place))
    .map(({ text, mended }) => hint(null, text, mended)),
  ...workflow.steps.flatMap((step) =>
    placesIn(step)
      .flatMap((place) => breakIn(called(step, workflow.steps), place))
      .map(({ text, mended }) => hint(step.id, text, () => replaceStep(workflow, step, mended()))),
  ),
];

/** 18. A drawing hides nothing. It came last, so it stands after the reading rules. */
export const nothingHidden: Rule = {
  number: 18,
  sentence:
    "A drawing hides nothing. A name and an answer stand on one line. No text has signs that nobody can see. In a command there are at most 8 spaces in a row after the first sign of a line, and at most 8 empty lines in a row.",
  check: (workflow) => [
    ...brokenLines(workflow),
    ...placesOfDrawing(workflow)
      .flatMap((place) => signIn("The drawing", place))
      .map(({ text, mended }): Finding => ({ stepId: null, text, mends: [mended] })),
    ...workflow.steps.flatMap((step) => inStep(workflow, step)),
  ],
};
