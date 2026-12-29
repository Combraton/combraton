// The words that an agent wrote into one step, field by field: which of them stand there, and where the
// person wrote too. What the person wrote is never replaced before they say so.
import * as Equal from "effect/Equal";

import { replaceStep } from "./mend.ts";
import { listed } from "./words.ts";
import type { Step, Workflow } from "./workflow.ts";

const wordFields = ["name", "brief", "gives", "command", "question", "answers"] as const;
type WordField = (typeof wordFields)[number];

/** One step before an agent wrote into it and after. */
export interface WrittenStep {
  readonly before: Step;
  readonly after: Step;
}

/** One field into which the agent wrote. */
export interface WrittenField {
  readonly field: WordField;
  /** What stood there before, as a person reads it. */
  readonly was: string;
  /** What the agent wrote there. */
  readonly is: string;
}

// What a step has in one of these fields. `undefined` where its kind has no such field.
const valueOf = (step: Step, field: WordField): unknown =>
  new Map<string, unknown>(Object.entries(step)).get(field);

const isSame = (one: Step, other: Step, field: WordField) =>
  Equal.equals(valueOf(one, field), valueOf(other, field));

// Each answer of a question stands on a line of its own.
function textOf(step: Step, field: WordField): string {
  if (field === "answers") {
    return step.kind === "question" ? step.answers.map(({ say }) => say).join("\n") : "";
  }
  const value = valueOf(step, field);
  return typeof value === "string" ? value : "";
}

const isWritten = ({ before, after }: WrittenStep, field: WordField) =>
  !isSame(before, after, field);

const fieldsOf = ({ before, after }: WrittenStep, fields: readonly WordField[]) =>
  fields.map((field) => ({ field, was: textOf(before, field), is: textOf(after, field) }));

/** Every field that the agent wrote. */
export const wordsWritten = (written: WrittenStep): readonly WrittenField[] =>
  fieldsOf(
    written,
    wordFields.filter((field) => isWritten(written, field)),
  );

/** Those of them in which the words of the agent do not stand now. */
export const wordsNotIn = (now: Step, written: WrittenStep): readonly WrittenField[] =>
  fieldsOf(
    written,
    wordFields.filter((field) => isWritten(written, field) && !isSame(now, written.after, field)),
  );

// Somebody else wrote there since: neither the words from before stand there, nor those of the agent.
const isTwice = (now: Step, written: WrittenStep, field: WordField) =>
  !isSame(now, written.before, field) && !isSame(now, written.after, field);

/** Those of them in which somebody else wrote too since then. */
export const wordsTwice = (now: Step, written: WrittenStep): readonly WrittenField[] =>
  wordsNotIn(now, written).filter(({ field }) => isTwice(now, written, field));

function withFields(
  workflow: Workflow,
  written: WrittenStep,
  isMeant: (now: Step, field: WordField) => boolean,
): Workflow {
  const step = workflow.steps.find(({ id }) => id === written.before.id);
  if (step === undefined || step.kind !== written.after.kind) return workflow;
  const fields = wordFields.filter((field) => isWritten(written, field) && isMeant(step, field));
  const words = Object.fromEntries(fields.map((field) => [field, valueOf(written.after, field)]));
  return replaceStep(workflow, step, { ...step, ...words });
}

/** Puts the words of the agent into the step as it is now, but not where somebody else wrote too. */
export const putWrittenWords = (workflow: Workflow, written: WrittenStep): Workflow =>
  withFields(workflow, written, (now, field) => !isTwice(now, written, field));

/** Puts all of them in, also where somebody else wrote. */
export const takeWrittenWords = (workflow: Workflow, written: WrittenStep): Workflow =>
  withFields(workflow, written, () => true);

const inSentence: Readonly<Record<WordField, (who: string) => string>> = {
  name: (who) => `the name of ${who}`,
  brief: (who) => `what ${who} is told`,
  gives: (who) => `what ${who} hands on`,
  command: (who) => `the command of ${who}`,
  question: (who) => `what ${who} asks`,
  answers: (who) => `the answers to ${who}`,
};

const ofIt: Readonly<Partial<Record<WordField, string>>> = {
  name: "its name",
  command: "its command",
  answers: "its answers",
};

/** These fields for the middle of a sentence. `who` names the step, and after that it is "it". */
export const fieldsInSentence = (fields: readonly WrittenField[], who: string): string =>
  listed(
    fields.map(({ field }, at) =>
      at === 0 ? inSentence[field](who) : (ofIt[field] ?? inSentence[field]("it")),
    ),
  );
