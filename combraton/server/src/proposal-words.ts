// What a person reads about a change before they press: what becomes different, which commands they have
// to read, what an agent chose by itself, and what can run again.
import {
  agentNames,
  changedSteps,
  checkWorkflow,
  describeChanges,
  describeLostGuards,
  effortName,
  fillText,
  quoted,
  type Step,
  stepsAfter,
  type Workflow,
} from "@combraton/drawing";
import type {
  ChangedStep,
  CommandToRead,
  InstructionToRead,
  PressOfProposal,
  ToNotice,
} from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { nameOfModel } from "./models.ts";

type Values = Readonly<Record<string, string>>;

/** What becomes different, in sentences of ours. It is never empty. */
export const changesIn = (before: Workflow, after: Workflow): readonly string[] => {
  const said = describeChanges(before, after);
  return said.length > 0
    ? said
    : ["Everything stays as it is. Only its order in the list changes."];
};

const stepWith = ({ steps }: Workflow, id: string) => steps.find((step) => step.id === id);

/** Each command that is new or another one, with the answers in it as a shell would get it. */
export const commandsToRead = (
  { before, after }: { readonly before: Workflow; readonly after: Workflow },
  now: Values,
  then: Values = now,
): readonly CommandToRead[] =>
  after.steps.flatMap((step) => {
    if (step.kind !== "check") return [];
    const old = stepWith(before, step.id);
    const was = old?.kind === "check" ? fillText(old.command, now) : null;
    const command = fillText(step.command, then);
    return was === command ? [] : [{ stepId: step.id, name: step.name, command, before: was }];
  });

/** All that an agent is told anew: its task, and what it has to hand on. Whole, as the agent gets it. */
export const instructionsToRead = (
  { before, after }: { readonly before: Workflow; readonly after: Workflow },
  now: Values,
  then: Values = now,
): readonly InstructionToRead[] =>
  after.steps.flatMap((step) => {
    if (!("agent" in step)) return [];
    const old = stepWith(before, step.id);
    const { id: stepId, name } = step;
    return (["brief", "gives"] as const).flatMap((what) => {
      const was = old !== undefined && "agent" in old ? fillText(old[what], now) : null;
      const text = fillText(step[what], then);
      return was === text ? [] : [{ stepId, name, what, text, before: was }];
    });
  });

/** The steps that this press changes, by the names that the person reads there. It is saved with it. */
export const stepsIn = (
  { before, after, commands, instructions }: PressOfProposal,
  now: Values,
  then: Values = now,
): readonly ChangedStep[] => {
  const readAnew = [...commands, ...instructions].map(({ stepId }) => stepId);
  return changedSteps(before, after, readAnew).map(({ what, step }) => {
    const name = fillText(step.name, what === "removed" ? now : then);
    return { stepId: step.id, what, name };
  });
};

/** What an agent may only choose when the person asked for it. We cannot know that, so we show it. */
const noticesOf = Effect.fnUntraced(function* (old: Step | undefined, step: Step) {
  if (!("agent" in step)) return [];
  const was = old !== undefined && "agent" in old ? old : null;
  const name = quoted(step.name);
  const agent = agentNames[step.agent];
  const told: ToNotice[] = [];
  const tell = (about: ToNotice["about"], text: string) =>
    void told.push({ stepId: step.id, about, text });
  if (step.files === "changes" && was?.files !== "changes") {
    tell("files", `${name} may change files.`);
  }
  if (was === null) tell("agent", `${name} is new, and ${agent} does it.`);
  else if (was.agent !== step.agent) {
    tell("agent", `${name} goes from ${agentNames[was.agent]} to ${agent}.`);
  }
  if (was?.model !== step.model) {
    const model = step.model === undefined ? null : yield* nameOfModel(step.model);
    const which = model === null ? "its usual model again" : `the model ${quoted(model)}`;
    if (model !== null || was !== null) tell("model", `${name} gets ${which}.`);
  }
  if (was?.effort !== step.effort) {
    const which =
      step.effort === undefined
        ? "its usual effort again"
        : `the effort ${quoted(effortName(step.effort))}`;
    tell("effort", `${name} gets ${which}.`);
  }
  return told;
});

/** What the person must not overlook: first what waits for less, then what an agent chose by itself. */
export const noticesIn = Effect.fnUntraced(function* (before: Workflow, after: Workflow) {
  const told = yield* Effect.forEach(after.steps, (step) =>
    noticesOf(stepWith(before, step.id), step),
  );
  return [...describeLostGuards(before, after), ...told.flat()] satisfies readonly ToNotice[];
});

/**
 * The steps that have begun, and that work again when a loop which was not there before sends the work
 * back. The runner then does all that comes after that step again, also what stands beside the loop.
 */
export function repeatedBy(before: Workflow, after: Workflow, begun: readonly string[]) {
  const isNew = after.loops.filter((loop) => !before.loops.some((old) => Equal.equals(old, loop)));
  const again = new Set(isNew.flatMap(({ backTo }) => [backTo, ...stepsAfter(after, backTo)]));
  return after.steps.flatMap(({ id }) => (begun.includes(id) && again.has(id) ? [id] : []));
}

/** What the checker found before and finds no more, and what it still finds. */
export function problemsIn(before: Workflow, after: Workflow) {
  const stillWrong = checkWorkflow(after, "person").problems;
  const mends = checkWorkflow(before, "person").problems.filter(
    (problem) => !stillWrong.some((other) => Equal.equals(problem, other)),
  );
  return { mends, stillWrong };
}
