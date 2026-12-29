// What the person reads about a place that was changed here and somewhere else.
import {
  type AgentId,
  agentNames,
  effortName,
  type Loop,
  type Step,
  type Workflow,
} from "@combraton/drawing";

import type { Drawing } from "./bring-together.ts";
import type { Clash } from "./clash.ts";

/** One thing to decide: what it is, what the other side has, and the two answers. */
interface ClashWords {
  readonly what: string;
  /** The other side's text, or `null` when there is nothing to read. */
  readonly theirs: string | null;
  readonly keep: string;
  readonly take: string;
}

/** What a person reads for a model of an agent. */
type NameOfModel = (agent: AgentId, model: string) => string;

// Where the name of a step stands in each sentence.
const ofStep: Readonly<Record<string, (name: string) => string>> = {
  name: (name) => `The name of “${name}”`,
  brief: (name) => `What “${name}” is asked to do`,
  gives: (name) => `What “${name}” hands on`,
  command: (name) => `The command of “${name}”`,
  question: (name) => `The question of “${name}”`,
  answers: (name) => `The answers to “${name}”`,
  agent: (name) => `Who does “${name}”`,
  model: (name) => `The model of “${name}”`,
  effort: (name) => `The effort of “${name}”`,
  files: (name) => `Whether “${name}” may change files`,
  after: (name) => `What “${name}” comes after`,
  kind: (name) => `What kind of step “${name}” is`,
};

const ofDrawing = {
  name: "The name of the drawing",
  summary: "The summary of the drawing",
  useWhen: "When to use this drawing",
  blanks: "What you are asked to fill in",
};

const stepOf = ({ steps }: Workflow, stepId: string) => steps.find(({ id }) => id === stepId);

const nameOf = (stepId: string, ...where: readonly Workflow[]) =>
  where.map((workflow) => stepOf(workflow, stepId)?.name).find((name) => name) ??
  "a step without a name";

/** The text that says what a step does: its brief, its command or its question. */
export const mainText = (step: Step) =>
  step.kind === "check" ? step.command : step.kind === "question" ? step.question : step.brief;

// One field of their step, as words.
function fieldText(
  theirs: Workflow,
  stepId: string,
  field: string,
  nameOfModel: NameOfModel = (_agent, model) => model,
): string | null {
  const step = stepOf(theirs, stepId);
  if (!step) return null;
  if (field === "kind") return mainText(step);
  if (field === "after") {
    return step.after.map((id) => nameOf(id, theirs)).join(", ") || "Nothing. It starts first.";
  }
  if (step.kind === "question" && field === "answers") {
    return step.answers.map(({ say }) => say).join(", ");
  }
  if ("agent" in step && field === "agent") return agentNames[step.agent];
  if ("files" in step && field === "files") {
    return step.files === "changes" ? "It may change files" : "It only reads files";
  }
  if ("agent" in step && field === "model") {
    return step.model === undefined ? "The usual one" : nameOfModel(step.agent, step.model);
  }
  if ("agent" in step && field === "effort") {
    return step.effort === undefined ? "The usual one" : effortName(step.effort);
  }
  const value = new Map<string, unknown>(Object.entries(step)).get(field);
  return typeof value === "string" ? value : null;
}

const loopText = (theirs: Workflow, stepId: string) =>
  theirs.loops
    .filter(({ from }) => from === stepId)
    .map(({ backTo, max }) => `Back to “${nameOf(backTo, theirs)}”, up to ${max + 1} rounds`)
    .join(". ") || "It goes back to no step.";

const choice = { keep: "Keep mine", take: "Take theirs" };

// What their arrows say, one sentence for each step.
const arrowText = (theirs: Workflow, stepIds: readonly string[]) =>
  stepIds
    .map((id) => `“${nameOf(id, theirs)}” comes after: ${fieldText(theirs, id, "after") ?? ""}`)
    .join("\n");

/** The line about a loop of mine that went with a step that was removed elsewhere. */
export function loopGoneWords({ from, backTo }: Loop, { workflow }: Drawing): string {
  const gone = nameOf(backTo, workflow);
  return `Your loop from “${nameOf(from, workflow)}” back to “${gone}” is gone: “${gone}” was removed elsewhere.`;
}

/** The words for one clash between what the person has and what the server has. */
export function clashWords(
  clash: Clash,
  mine: Drawing,
  theirs: Drawing,
  nameOfModel: NameOfModel,
): ClashWords {
  const changed = (what: string, text: string | null) => ({
    what: `${what} was changed elsewhere too.`,
    theirs: text,
    ...choice,
  });
  if (clash.of === "drawing") {
    const text = clash.field === "blanks" ? null : theirs.workflow[clash.field];
    return changed(ofDrawing[clash.field], text);
  }
  if (clash.of === "answer") {
    const ask = [...mine.workflow.blanks, ...theirs.workflow.blanks].find(
      ({ id }) => id === clash.blankId,
    )?.ask;
    return changed(
      `Your answer to “${ask ?? clash.blankId}”`,
      theirs.values[clash.blankId] || "Nothing",
    );
  }
  if (clash.of === "arrows") {
    const names = clash.stepIds.map((id) => `“${nameOf(id, mine.workflow, theirs.workflow)}”`);
    const what = `What ${names.join(" and ")} come${names.length === 1 ? "s" : ""} after`;
    return changed(what, arrowText(theirs.workflow, clash.stepIds));
  }
  const name = nameOf(clash.stepId, mine.workflow, theirs.workflow);
  if (clash.of === "loop") {
    return changed(`Where “${name}” goes back to`, loopText(theirs.workflow, clash.stepId));
  }
  if (clash.of === "step") {
    const what = ofStep[clash.field]?.(name) ?? `Something in “${name}”`;
    return changed(what, fieldText(theirs.workflow, clash.stepId, clash.field, nameOfModel));
  }
  if (clash.by === "theirs") {
    const what = `This step was removed elsewhere: “${name}”.`;
    return { what, theirs: null, keep: "Put it back with my text", take: "Leave it out" };
  }
  const step = stepOf(theirs.workflow, clash.stepId);
  const what = `You took out “${name}”, and it was changed elsewhere.`;
  return { what, theirs: step ? mainText(step) : null, ...choice };
}
