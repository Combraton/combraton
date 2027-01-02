// The words that the sentences about a change are made of.
import { isWriter } from "./order.ts";
import { agentNames, quoted } from "./words.ts";
import type { Step, Workflow } from "./workflow.ts";

/** One change in words, without the full stop. The heaviest one is told, the others are counted. */
export interface Said {
  readonly weight: number;
  readonly sentence: string;
  /** It is about a command, so it may be the reason why nothing proves the result any more. */
  readonly aboutProof?: boolean;
  /** Another sentence says why already, so the short form leaves this one out. */
  readonly follows?: boolean;
}

/** Puts a change into words, with how important it is. */
export const say = (weight: number, sentence: string, aboutProof = false): Said => ({
  weight,
  sentence,
  aboutProof,
});

/** How a sentence calls a step. `capital` makes the start of a sentence of it. */
export const stepCalled = ({ name }: Step): string =>
  name.trim() === "" ? "a step without a name" : quoted(name);

/** A step that is in both drawings. */
export type Pair = readonly [before: Step, after: Step];

/** Both drawings, and which steps are the same in them. */
export interface Drawings {
  readonly before: Workflow;
  readonly after: Workflow;
  readonly pairs: readonly Pair[];
}

/** Finds each step again: by its id, or by its name, because an agent may write new ids. */
export function pairSteps(before: Workflow, after: Workflow): readonly Pair[] {
  const pairs: Pair[] = [];
  const isFree = (step: Step) => !pairs.some((pair) => pair.includes(step));
  const isSame: ReadonlyArray<(one: Step, other: Step) => boolean> = [
    (one, other) => one.id === other.id,
    (one, other) => one.name.trim().toLowerCase() === other.name.trim().toLowerCase(),
  ];
  for (const same of isSame) {
    for (const step of before.steps.filter(isFree)) {
      const found = after.steps.find(
        (other) => isFree(other) && other.kind === step.kind && same(step, other),
      );
      if (found) pairs.push([step, found]);
    }
  }
  return pairs;
}

/**
 * Who does a step and what they do: "Codex" and "checks", "the tests" and "run". `does` is `null`
 * when these words fit two steps, and `who` is then the name of the step.
 */
export interface Doing {
  readonly who: string;
  readonly does: string | null;
}

function plainDoing(step: Step): Doing {
  switch (step.kind) {
    case "agent":
      return { who: agentNames[step.agent], does: isWriter(step) ? "builds" : "reads" };
    case "review":
      return { who: agentNames[step.agent], does: "checks" };
    case "check":
      return /\btests?\b/i.test(step.name)
        ? { who: "the tests", does: "run" }
        : { who: stepCalled(step), does: "runs" };
    case "question":
      return { who: "you", does: "decide" };
  }
}

/** Whether "Codex checks" can mean only this step of its drawing. */
export function isOnlyOne(step: Step, { steps }: Workflow): boolean {
  const { who, does } = plainDoing(step);
  return steps.every((other) => {
    const same = plainDoing(other);
    return other === step || same.who !== who || same.does !== does;
  });
}

/** The shortest words for a step that can mean no other one. */
export const doing = (step: Step, workflow: Workflow): Doing =>
  isOnlyOne(step, workflow) ? plainDoing(step) : { who: stepCalled(step), does: null };
