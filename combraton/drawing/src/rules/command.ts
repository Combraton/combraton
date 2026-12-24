// The rule that nothing is hidden. A person reads a drawing before it runs, so it must show all it does.
import { placeAt, unseenIn } from "../unseen.ts";
import { called } from "../words.ts";
import type { Step, Workflow } from "../workflow.ts";
import { at, type Finding, type Rule } from "./rule.ts";

const MOST_SPACES = 8;
// What stands before the first sign of a line only moves it to the right, as in Python.
const MOST_AT_THE_START = 80;
const spaces = new RegExp(`[ \\t]{${MOST_SPACES + 1},}`, "g");
// Eight empty lines are nine line breaks in a row.
const emptyLines = /\n(?:[ \t]*\n){9}/;

const wideGapIn = (command: string): string | null => {
  for (const { 0: gap, index } of command.matchAll(spaces)) {
    const startsLine = index === 0 || command[index - 1] === "\n";
    if (startsLine && gap.length <= MOST_AT_THE_START) continue;
    return `${gap.length} spaces in a row in its command ${placeAt(command, index)}`;
  }
  const index = command.search(emptyLines);
  if (index === -1) return null;
  return `more than 8 empty lines in a row in its command ${placeAt(command, index)}`;
};

const sentence = (whose: string, what: string, text: string, anySpace = true): string | null => {
  const unseen = unseenIn(text, { anySpace });
  if (unseen === null) return null;
  return `${whose} has a sign in ${what} that nobody can see: ${unseen.where}. ${unseen.instead}`;
};

const inCommand = (name: string, command: string): string | null => {
  const unseen = sentence(name, "its command", command, false);
  if (unseen !== null) return unseen;
  const gap = wideGapIn(command);
  if (gap === null) return null;
  return `${name} has ${gap}, and what comes after them is easy to miss. Leave at most 8.`;
};

const inStep = (step: Step, name: string): readonly (string | null)[] => {
  const inName = sentence(name, "its name", step.name);
  switch (step.kind) {
    case "check":
      return [inName, inCommand(name, step.command)];
    case "question": {
      const answers = step.answers.map(({ say }) => sentence(name, "an answer", say));
      return [inName, sentence(name, "its question", step.question), ...answers];
    }
    case "agent":
    case "review":
      return [
        inName,
        sentence(name, "its brief", step.brief),
        sentence(name, "what it hands on", step.gives),
      ];
  }
};

const inDrawing = ({ name, summary, useWhen, blanks }: Workflow): readonly (string | null)[] => {
  const say = (what: string, text: string) => sentence("The drawing", what, text);
  return [
    say("its name", name),
    say("its summary", summary),
    say("the text about when to use it", useWhen),
    ...blanks.flatMap(({ id, ask, example }) => [
      say(`the question for "${id}"`, ask),
      say(`the example for "${id}"`, example),
    ]),
  ];
};

const isText = (text: string | null) => text !== null;

// Names and answers are quoted inside our own sentences and receipts, so each stands on one line.
const lineBreak = /[\n\r\u0085\u2028\u2029]/u;
const broken = (stepId: string | null, whose: string, what: string): Finding => ({
  stepId,
  text: `${whose} has a line break in ${what}. Write it on one line.`,
});

const brokenLines = ({ name, steps }: Workflow): readonly Finding[] => [
  ...(lineBreak.test(name) ? [broken(null, "The drawing", "its name")] : []),
  ...steps.flatMap((step) => {
    const whose = called(step, steps);
    const answers = step.kind === "question" ? step.answers : [];
    return [
      ...(lineBreak.test(step.name) ? [broken(step.id, whose, "its name")] : []),
      ...(answers.some(({ say }) => lineBreak.test(say))
        ? [broken(step.id, whose, "an answer")]
        : []),
    ];
  }),
];

/** 18. A drawing hides nothing. It came last, so it stands after the reading rules. */
export const nothingHidden: Rule = {
  number: 18,
  sentence:
    "A drawing hides nothing. A name and an answer stand on one line. No text has signs that nobody can see. In a command there are at most 8 spaces in a row after the first sign of a line, and at most 8 empty lines in a row.",
  check: (workflow) => {
    const { steps } = workflow;
    const aboutAll = inDrawing(workflow).filter(isText);
    return [
      ...brokenLines(workflow),
      ...aboutAll.map((text): Finding => ({ stepId: null, text })),
      ...steps.flatMap((step) =>
        inStep(step, called(step, steps))
          .filter(isText)
          .map((text) => at(step, text)),
      ),
    ];
  },
};
