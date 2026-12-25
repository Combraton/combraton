// What a step was given, part by part, and what the person changes of it for a second path.
import type { Step } from "@combraton/drawing";
import type { CallInput, GivenChange } from "@combraton/drawing/views";
import { givenParts, type NumberedRunEvent, readHistory, type RunInput } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { wrongInput } from "./errors.ts";
import type { RunRecord } from "./records.ts";
import { givenTo } from "./step-notes.ts";

interface Round {
  readonly step: Step;
  readonly round: number;
}

/** The parts of what a step was told in one round, as the runner put them together. */
export const partsIn = (
  run: RunRecord,
  events: readonly NumberedRunEvent[],
  { step, round }: Round,
) => {
  const input: RunInput = { ...run.plan, folder: run.folder ?? run.plan.projectFolder };
  const start = events.findLast(
    ({ event }) =>
      event.type === "stepStarted" && event.stepId === step.id && event.round === round,
  );
  const before = events.filter(({ number }) => number < (start?.number ?? Infinity));
  return givenParts(input, step, readHistory(input, before));
};

/** The notes from memory that the person left out for this step of a path. */
export const leftOutOf = ({ plan }: Pick<RunRecord, "plan">, stepId: string) =>
  (plan.given?.stepId === stepId ? plan.given.changes : []).flatMap((one) =>
    one.part === "memory" ? [{ memoryId: one.memoryId, text: one.text }] : [],
  );

const notGiven = (what: string) =>
  wrongInput(`This step was not given ${what}.`, "Open what it was given again, and look there.");

const roundsOf = (events: readonly NumberedRunEvent[], stepId: string) =>
  events.findLast(({ event }) => event.type === "stepStarted" && event.stepId === stepId)?.event;

/**
 * What the person changed, as the second path keeps it, or nothing. Each part must be one that the
 * step was given in its last round. What a note from memory said is read here and not believed.
 */
export const givenFor = Effect.fnUntraced(function* (
  run: RunRecord,
  events: readonly NumberedRunEvent[],
  step: Step,
  { kind, changes = [] }: Pick<CallInput<"branchFrom">, "kind" | "changes">,
) {
  if (changes.length === 0) return undefined;
  if (kind !== "redo" || (step.kind !== "agent" && step.kind !== "review")) {
    return yield* wrongInput(
      "Only a step that an agent does again can be given something else.",
      'Choose the step of an agent, then "Redo this step".',
    );
  }
  const started = roundsOf(events, step.id);
  const round = started?.type === "stepStarted" ? started.round : 0;
  const parts = partsIn(run, events, { step, round });
  const { memoryGiven } = yield* givenTo(run, { stepId: step.id, round });
  const checked: GivenChange[] = [];
  for (const change of changes) {
    if (change.part === "memory") {
      const note = memoryGiven.find(({ memoryId }) => memoryId === change.memoryId);
      if (note === undefined) return yield* notGiven("this note");
      checked.push({ ...change, text: note.quote ?? note.text });
      continue;
    }
    const from = change.part === "handOff" ? change.stepId : undefined;
    const now = parts.find((one) => one.part === change.part && one.from === from);
    if (now === undefined) return yield* notGiven("what this step handed on");
    if (change.text?.trim() === "") {
      return yield* wrongInput(
        "A part that you changed is empty.",
        "Write something, or remove it.",
      );
    }
    if (change.text !== now.text) checked.push(change);
  }
  return checked.length === 0 ? undefined : { stepId: step.id, changes: checked };
});
