// What an agent may write into one step when the person asks for it: the words that are missing or
// wrong there. Everything else in its answer is left out, whatever it is.
import * as Equal from "effect/Equal";

import { type CheckResult, checkWorkflow, type Problem, type RuleId } from "./check.ts";
import { replaceStep } from "./mend.ts";
import type { Step, Workflow } from "./workflow.ts";
import { quoted } from "./words.ts";

const [complete, realQuestions, blanksFit] = [1, 10, 11] as const satisfies readonly RuleId[];
const ofWords: ReadonlySet<RuleId> = new Set([complete, realQuestions, blanksFit]);

/** What keeps a drawing from running and is mended with other words in this one step. */
export const missingWords = (problems: readonly Problem[], stepId: string): readonly Problem[] =>
  problems.filter(
    (one) =>
      one.stepId === stepId && stepId !== "" && one.level === "mustFix" && ofWords.has(one.rule),
  );

const isEmpty = (text: string) => text.trim() === "";

// The step with the words of the answer where its own are missing or wrong. Only these can come from
// an agent: never who does the step, what it may do with files, or when it starts.
function withWords(step: Step, from: Step, broken: ReadonlySet<RuleId>): Step | null {
  const name = isEmpty(step.name) ? from.name : step.name;
  const task = (own: string, other: string) =>
    isEmpty(own) || broken.has(blanksFit) ? other : own;
  if (step.kind === "check") {
    return from.kind === "check"
      ? { ...step, name, command: task(step.command, from.command) }
      : null;
  }
  if (step.kind === "question") {
    if (from.kind !== "question") return null;
    const answers =
      broken.has(realQuestions) || broken.has(blanksFit) ? from.answers : step.answers;
    return { ...step, name, question: task(step.question, from.question), answers };
  }
  if (from.kind === "check" || from.kind === "question") return null;
  const gives = isEmpty(step.gives) ? from.gives : step.gives;
  return { ...step, name, brief: task(step.brief, from.brief), gives };
}

const placesOf = (problems: readonly Problem[]) =>
  new Set(problems.map(({ rule, stepId }) => `${rule} ${stepId}`));

/**
 * The drawing with what the answer of an agent says for this one step, and what is still wrong with
 * that: words that are missing, or something that was right before. What was broken elsewhere stays so.
 */
export function readWrittenStep(before: Workflow, stepId: string, answer: Workflow): CheckResult {
  const was = checkWorkflow(before, "person").problems;
  const own = before.steps.find(({ id }) => id === stepId);
  const other = answer.steps.find(({ id }) => id === stepId);
  const broken = new Set(missingWords(was, stepId).map(({ rule }) => rule));
  const step = own && other ? withWords(own, other, broken) : null;
  if (!own || step === null) {
    const text = `The step ${quoted(stepId)} is not in your answer, or it is of another kind. Keep its id and its kind.`;
    const problem: Problem = { rule: complete, level: "mustFix", stepId, text };
    return { workflow: before, problems: [problem], canRun: false };
  }
  const workflow = replaceStep(before, own, step);
  const now = checkWorkflow(workflow, "person").problems;
  const known = placesOf(was);
  const left = new Set([
    ...missingWords(now, stepId),
    ...now.filter((one) => one.level === "mustFix" && !known.has(`${one.rule} ${one.stepId}`)),
  ]);
  return { workflow, problems: [...left], canRun: left.size === 0 };
}

const wordFields = ["name", "brief", "gives", "command", "question", "answers"] as const;

/** One step before an agent wrote into it and after. */
interface WrittenStep {
  readonly before: Step;
  readonly after: Step;
}

// The words that the agent wrote, by the name of their field.
const wordsIn = ({ before, after }: WrittenStep) => {
  const [was, is] = [before, after].map((step) => new Map(Object.entries(step)));
  return wordFields.flatMap((field) =>
    Equal.equals(was?.get(field), is?.get(field))
      ? []
      : [{ field, was: was?.get(field), is: is?.get(field) }],
  );
};

/**
 * Whether somebody else wrote at the same place since: neither the words from before stand there, nor
 * those of the agent.
 */
export function isWrittenTwice(now: Step, written: WrittenStep): boolean {
  const own = new Map(Object.entries(now));
  return wordsIn(written).some(
    ({ field, was, is }) => !Equal.equals(own.get(field), was) && !Equal.equals(own.get(field), is),
  );
}

/** Whether the words of the agent stand in the step, as it wrote them. */
export function hasWrittenWords(now: Step, written: WrittenStep): boolean {
  const own = new Map(Object.entries(now));
  return wordsIn(written).every(({ field, is }) => Equal.equals(own.get(field), is));
}

/** Puts the words of the agent into the step as it is now, and leaves everything else in it. */
export function putWrittenWords(workflow: Workflow, written: WrittenStep): Workflow {
  const step = workflow.steps.find(({ id }) => id === written.before.id);
  if (step === undefined || step.kind !== written.after.kind) return workflow;
  const words = Object.fromEntries(wordsIn(written).map(({ field, is }) => [field, is]));
  return replaceStep(workflow, step, { ...step, ...words });
}
