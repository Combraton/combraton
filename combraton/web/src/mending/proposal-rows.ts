// The steps that a press on "Apply" touches, as the box shows them. All of it is read from what the server
// says that the press would do, never from the proposal itself: a part of that may not happen any more.
import {
  agentNames,
  type Answer,
  capital,
  changedSteps,
  keyShapesHidden,
  keysHidden,
  listed,
  loopsFrom,
  quoted,
  type Step,
  type StepChange,
  stepOrder,
  type Workflow,
} from "@combraton/drawing";
import type { PressOfProposal } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";

import { filled } from "../drawing/words.ts";

type Both = Pick<PressOfProposal, "before" | "after">;
type Values = Readonly<Record<string, string>>;

/** One step that becomes another one. */
export interface StepRow {
  readonly stepId: string;
  readonly what: StepChange;
  readonly name: string;
  /** What that means, in a sentence of ours. */
  readonly says: string;
  /** What the person would be asked, where that is new. The server lists only what agents are told. */
  readonly asks: { readonly question: string; readonly answers: readonly Answer[] } | null;
}

// Every part of a step has its words here, or the types do not fit.
type PartOf<One> = One extends Step ? Exclude<keyof One, "id"> : never;
const partNames: Readonly<Record<PartOf<Step>, string>> = {
  kind: "what kind of step it is",
  name: "its name",
  agent: "its agent",
  model: "its model",
  effort: "its effort",
  files: "whether it may change files",
  brief: "its instructions",
  gives: "what it hands on",
  command: "its command",
  question: "its question",
  answers: "its answers",
  after: "what it waits for",
};

// "Its instructions are different", also when that is all.
const plural: ReadonlySet<string> = new Set([partNames.brief, partNames.answers]);

const differentWords = (parts: readonly string[]): string => {
  const areMany = parts.length > 1 || parts.some((part) => plural.has(part));
  return `${capital(listed(parts))} ${areMany ? "are" : "is"} different.`;
};

function differentParts(old: Step, step: Step, { before, after }: Both): readonly string[] {
  const [was, is] = [old, step].map((one) => new Map<string, unknown>(Object.entries(one)));
  const parts = Object.entries(partNames)
    .filter(([part]) => !Equal.equals(was?.get(part), is?.get(part)))
    .map(([, name]) => name);
  const isSameLoop = Equal.equals(loopsFrom(before, old.id), loopsFrom(after, step.id));
  return isSameLoop ? parts : [...parts, "where it sends the work back to"];
}

const nouns = { agent: "step", review: "review", check: "check", question: "question" } as const;

function newSays(step: Step, nameOf: (id: string) => string): string {
  const waits = listed(step.after.map((id) => quoted(nameOf(id))));
  const when = waits === "" ? "at the start" : `after ${waits}`;
  if (step.kind === "agent") return `${agentNames[step.agent]} does it, ${when}.`;
  if (step.kind === "review") return `A review by ${agentNames[step.agent]}, ${when}.`;
  return step.kind === "check" ? `A check, ${when}.` : `A question to you, ${when}.`;
}

/** Each step that is new, another one or gone after the press, in the order of the drawing. */
export function stepRowsOf(
  can: Both & Pick<PressOfProposal, "commands" | "instructions">,
  values: Values,
): readonly StepRow[] {
  const { before, after, commands, instructions } = can;
  const nameIn = (workflow: Workflow) => (id: string) => {
    const step = workflow.steps.find((one) => one.id === id);
    const name = keysHidden(filled(step?.name ?? "", workflow, values)).trim();
    return name === "" ? `Step ${stepOrder(workflow).indexOf(id) + 1}` : name;
  };
  const asksOf = (step: Step): StepRow["asks"] =>
    step.kind !== "question"
      ? null
      : {
          question: keyShapesHidden(filled(step.question, after, values)),
          answers: step.answers.map((one) => ({ ...one, say: keyShapesHidden(one.say) })),
        };
  const readAnew = [...commands, ...instructions].map(({ stepId }) => stepId);
  return changedSteps(before, after, readAnew).map(({ what, step }): StepRow => {
    const { id: stepId, kind } = step;
    if (what === "removed") {
      const says = `This ${nouns[kind]} ${kind === "question" ? "is not asked" : "does not run"} any more.`;
      return { stepId, what, name: nameIn(before)(stepId), says, asks: null };
    }
    const name = nameIn(after)(stepId);
    const old = before.steps.find(({ id }) => id === stepId);
    if (old === undefined) {
      const says = newSays(step, nameIn(after));
      return { stepId, what, name, says, asks: asksOf(step) };
    }
    // Another answer in a blank changes a text that is written the same way as before.
    const filledAnew = [
      ...commands.filter((one) => one.stepId === stepId).map(() => partNames.command),
      ...instructions.filter((one) => one.stepId === stepId).map((one) => partNames[one.what]),
    ];
    const parts = [...new Set([...filledAnew, ...differentParts(old, step, can)])];
    const isAskedAnew = parts.includes(partNames.question) || parts.includes(partNames.answers);
    const asks = isAskedAnew ? asksOf(step) : null;
    return { stepId, what, name, says: differentWords(parts), asks };
  });
}
