// What a run is told of the steps that it takes over: a second path from the first one, or a new run
// from an older one.
import type { Step } from "@combraton/drawing";
import type { BranchKind } from "@combraton/drawing/views";
import {
  answerAt,
  besideResult,
  type FilePoint,
  type NumberedRunEvent,
  type ReusedStep,
  type RunEvent,
  saidIn,
} from "@combraton/runner";

import type { First } from "./branch.ts";
import type { Progress } from "./progress.ts";
import type { RunPlan } from "./records.ts";
import { changedBy, type EndedRound, endedRounds, withTaken } from "./run-past.ts";

const lines = (...texts: readonly string[]) => texts.filter((text) => text !== "").join("\n");

type EventOf<Type extends RunEvent["type"]> = Extract<RunEvent, { readonly type: Type }>;

const lastOf = <Type extends "stepEnded" | "checkEnded" | "answered">(
  events: readonly NumberedRunEvent[],
  type: Type,
  stepId: string,
) =>
  events
    .map(({ event }) => event)
    .findLast((event): event is EventOf<Type> => event.type === type && event.stepId === stepId);

/** The result of a step in words, as the agents after it get to read it. */
const resultOf = (step: Step, events: readonly NumberedRunEvent[]) => {
  if (step.kind === "check") {
    const end = lastOf(events, "checkEnded", step.id);
    const how = end?.exitCode === 0 ? "passed" : "did not pass";
    return { result: `The command "${step.command}" ${how}.`, said: end?.output.trim() ?? "" };
  }
  if (step.kind === "question") {
    const answer = lastOf(events, "answered", step.id)?.answer;
    return { result: (answer && answerAt(step, answer)) ?? "none", said: "" };
  }
  const end = lastOf(events, "stepEnded", step.id)?.end;
  if (end === undefined) return { result: "", said: "" };
  const said = lines(besideResult(end), end.said === end.result ? "" : end.said);
  return { result: end.result, said };
};

/** The results that a second path hands on. A step that the first one took from a chat stays so. */
export const reusedSteps = (
  { plan }: { readonly plan: RunPlan },
  { workflow, steps }: Progress,
  events: readonly NumberedRunEvent[],
  kept: readonly string[],
): readonly ReusedStep[] =>
  workflow.steps
    .filter(({ id }) => kept.includes(id))
    .map(
      (step) =>
        // What was sent back to it since was done anew, and has a newer result.
        plan.reused.find(({ stepId }) => stepId === step.id && steps.get(stepId)?.reused) ?? {
          stepId: step.id,
          ...resultOf(step, events),
          chatId: steps.get(step.id)?.chatId ?? null,
        },
    );

/** The part of an event that the cards and the proof need. The texts are in `reused` already. */
const shortened = (event: RunEvent): RunEvent => {
  if (event.type === "stepStarted") return { ...event, brief: null };
  if (event.type === "checkEnded") return { ...event, output: "" };
  if (event.type !== "stepEnded") return event;
  return { ...event, end: { ...event.end, said: "", notes: [] } };
};

/**
 * How the kept steps ended on the first path: the last end of each, and every round that changed
 * files or made some outside. They get numbers below 1, so that they come before all that happens on the second path.
 */
export function takenEvents(
  events: readonly NumberedRunEvent[],
  rounds: readonly EndedRound[],
  kept: readonly string[],
): readonly NumberedRunEvent[] {
  const isKept = (round: EndedRound) =>
    changedBy(round).length > 0 || (round.end.made ?? []).length > 0;
  const changes = new Set(rounds.filter(isKept).map(({ number }) => number));
  const last = events.at(-1)?.number ?? 0;
  const ends = ["stepStarted", "stepEnded", "checkEnded", "answered"];
  const isLast = ({ number, event }: NumberedRunEvent) =>
    "stepId" in event &&
    kept.includes(event.stepId ?? "") &&
    ends.includes(event.type) &&
    events.findLast(
      (one) =>
        one.event.type === event.type && "stepId" in one.event && one.event.stepId === event.stepId,
    )?.number === number;
  return events
    .filter(
      (one) =>
        isLast(one) ||
        (changes.has(one.number) &&
          one.event.type === "stepEnded" &&
          kept.includes(one.event.stepId)),
    )
    .map((one) => ({ ...one, number: one.number - last, event: shortened(one.event) }));
}

/** What a run keeps of the one that it leaves: also what that one had taken over itself. */
export const takenFrom = (
  { run, progress, events }: First,
  { files, kept }: { readonly files: FilePoint; readonly kept: readonly string[] },
): Required<Pick<RunPlan, "reused" | "taken">> => {
  const all = withTaken(run, events);
  return {
    reused: reusedSteps(run, progress, events, kept),
    taken: { files, events: takenEvents(all, endedRounds(run, all), kept) },
  };
};

type Told = Pick<First, "run" | "folder" | "events">;

const saidUntil = ({ run, folder, events }: Told, until = Infinity) =>
  saidIn(
    { ...run.plan, folder },
    events.filter(({ number }) => number < until),
  );

/** What was said to a step of the other run after the new one left it. */
export const saidLaterIn = (first: Told, stepId: string, until: number) =>
  saidUntil(first)
    .slice(saidUntil(first, until).length)
    .filter(({ to }) => to.includes(stepId));

/**
 * What was said before the new run left the other one. A step that is done again hears all that was
 * said to itself, also later: nothing that the person asked of it may get lost.
 */
export const saidBeforeIn = (
  first: Told,
  { stepId, kind }: { readonly stepId: string; readonly kind: BranchKind },
  until: number,
) => [...saidUntil(first, until), ...(kind === "redo" ? saidLaterIn(first, stepId, until) : [])];
