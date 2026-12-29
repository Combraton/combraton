// From which steps of an older run a new one can start: with which files, and which results it keeps.
import { stepsBefore, type Workflow } from "@combraton/drawing";
import type { CallInput, StartPlace, StartPlaces } from "@combraton/drawing/views";
import type { FilePoint } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { branchPoint, startOf, startsIn } from "./branch-point.ts";
import { type First, folderToLeave } from "./branch.ts";
import { otherWho } from "./done-by.ts";
import { mayBeMerged, notNow, runItAgain } from "./errors.ts";
import { nameOfRun, refuseOtherMerged, whoDid } from "./family.ts";
import { saidLaterIn } from "./from-first-path.ts";
import { typedGoalOf } from "./goal.ts";
import { asInRun, nextNumber } from "./new-run.ts";
import type { ReadyAgents } from "./ready-agents.ts";
import type { RunRecord, WorkRecord } from "./records.ts";
import { failedStepOf } from "./run-list.ts";
import { eventsOf } from "./run-past.ts";
import { refuseOpenRun, workToRun } from "./start-run.ts";
import { Store } from "./store.ts";
import { readEnd } from "./unread-end.ts";
import { progressOf, runView } from "./view.ts";

/** An older run that is over, with the drawing that a new one from it would have. */
export interface Source extends Omit<First, "step"> {
  readonly runs: readonly RunRecord[];
  readonly workflow: Workflow;
}

/** Where a new run would leave the old one. */
interface Place {
  readonly kept: readonly string[];
  readonly files: FilePoint;
  /** What was said in the old run from this event on belongs only to that run. */
  readonly saidUntil: number;
  /** When the files were saved. */
  readonly filesFrom: string;
}

/** Why there is none, and what the person can do. */
interface NoPlace {
  readonly why: string;
  readonly nextAction: string;
}

const neverThere = "so another one could never go there";
const earlier = "Choose an earlier step, or press “Run it again”.";

/** An older run that something can start from, for the drawing of its work as it is now. */
export const readSource = Effect.fnUntraced(function* (runId: string, drawn: Workflow) {
  const store = yield* Store;
  const saved = yield* store.run(runId);
  yield* refuseOpenRun(yield* store.runsOf(saved.workId), drawn);
  const run = yield* readEnd(saved);
  if (run.mergedAt !== null) {
    return yield* notNow(`This run is in your folder already, ${neverThere}.`, runItAgain);
  }
  const runs = yield* store.runsOf(run.workId);
  if (run.seen.merging) return yield* mayBeMerged(nameOfRun(run, runs));
  yield* refuseOtherMerged(run, neverThere);
  const folder = yield* folderToLeave(run);
  const events = yield* eventsOf(run);
  const { progress } = progressOf(run, events);
  const workflow = asInRun(run.plan, drawn);
  const source: Source = { run, runs, folder, events, progress, workflow };
  return source;
});

/** Why a step that this run did not do itself is no place to start from. */
const notDoneHere = ({ run, runs }: Source, stepId: string): NoPlace => {
  const other = whoDid(run, stepId, runs);
  if (other === run) {
    return {
      why: "This step is your own chat, so no run does it.",
      nextAction: "Choose a later step.",
    };
  }
  return {
    why: `This ${run.path === "second" ? "path" : "run"} took this step over and did not run it.`,
    nextAction: `Open ${nameOfRun(other, runs)}, and start from this step there.`,
  };
};

/** The files of the moment right before a step, and never those of another moment. */
function filesAt(
  { run, events }: Source,
  stepId: string,
): NoPlace | { readonly files: FilePoint; readonly number: number } {
  const itself = startOf(run.plan.workflow, events, stepId);
  if (itself === undefined) {
    const isOlder = startsIn(events).some((start) => start.stepId === stepId);
    const why = isOlder
      ? "The work went back to an earlier step, and this one has not run since."
      : "This step has not run.";
    return { why, nextAction: earlier };
  }
  const isQuestion = (id: string) =>
    run.plan.workflow.steps.find((step) => step.id === id)?.kind === "question";
  // A question changes no files, so those of the next step are the same.
  const saved = startsIn(events).find(
    (start) => start.number >= itself.number && !isQuestion(start.stepId),
  );
  if (saved === undefined) {
    return {
      why: "Nothing ran after this question, so its files were not saved.",
      nextAction: earlier,
    };
  }
  if (saved.files !== null) return { files: saved.files, number: saved.number };
  return {
    why: "The files from right before this step were not saved, so nobody can start from there.",
    nextAction: earlier,
  };
}

/** Why the results before a step cannot be taken over, or `null` when they can. */
const whyNotKept = Effect.fnUntraced(function* (
  { run, workflow }: Source,
  stepId: string,
  kept: readonly string[],
): Effect.fn.Return<NoPlace | null, never, ReadyAgents> {
  const { steps } = run.plan.workflow;
  const nameOf = (id: string) => steps.find((step) => step.id === id)?.name ?? "A step";
  const before = [...(stepsBefore(run.plan.workflow).get(stepId) ?? [])];
  const open = before.find((id) => !kept.includes(id));
  if (open !== undefined) {
    return { why: `“${nameOf(open)}” before it did not come to a good end.`, nextAction: earlier };
  }
  const inChat = run.plan.reused.filter((one) => one.inChat).map((one) => one.stepId);
  if (kept.every((id) => inChat.includes(id))) {
    return {
      why: "Nothing was done before this step, so there is nothing to take over.",
      nextAction: runItAgain,
    };
  }
  const now = new Map(workflow.steps.map((step) => [step.id, step]));
  if (!now.has(stepId)) {
    return { why: "This step is not in the drawing any more.", nextAction: earlier };
  }
  const changed = steps.find(
    (step) => kept.includes(step.id) && !Equal.equals(now.get(step.id), step),
  );
  if (changed === undefined) return null;
  // On a new path another agent can have done a step without any change of the drawing.
  const who = yield* otherWho(changed, now.get(changed.id));
  if (who !== null) {
    const where = run.path === "second" ? "on this path" : "in this run";
    return {
      why: `${who.did} did “${changed.name}” ${where}, and the drawing gives that step to ${who.drawn}.`,
      nextAction: `Give it to ${who.did} in the drawing, or press “Run it again”.`,
    };
  }
  return {
    why: `“${changed.name}” is drawn in another way since this run, so its result does not fit.`,
    nextAction: "Undo that change in the drawing, or press “Run it again”.",
  };
});

/** Where a new run from this step would leave the old one, or why it cannot. */
export const placeAt = Effect.fnUntraced(function* (
  source: Source,
  stepId: string,
): Effect.fn.Return<Place | NoPlace, never, ReadyAgents> {
  const { progress, events } = source;
  if (progress.steps.get(stepId)?.reused) return notDoneHere(source, stepId);
  const found = filesAt(source, stepId);
  if ("why" in found) return found;
  const { files, number } = found;
  const { kept, saidUntil } = branchPoint(progress, events, { stepId, kind: "redo" });
  const why = yield* whyNotKept(source, stepId, kept);
  if (why !== null) return why;
  const filesFrom = events.find((event) => event.number === number)?.at ?? source.run.startedAt;
  return { kept, files, saidUntil, filesFrom };
});

const shown = Effect.fnUntraced(function* (
  source: Source,
  stepId: string,
): Effect.fn.Return<StartPlace, never, ReadyAgents> {
  const place = yield* placeAt(source, stepId);
  if ("why" in place) return { stepId, canStart: false, ...place };
  const { kept, filesFrom, saidUntil } = place;
  const again = source.workflow.steps.map(({ id }) => id).filter((id) => !kept.includes(id));
  const saidLater = saidLaterIn(source, stepId, saidUntil).map(({ text }) => text);
  const told = { stepId, canStart: true, kept, again, filesFrom } as const;
  return saidLater.length === 0 ? told : { ...told, saidLater };
});

/** The goal of a run from a step: what the person typed, or what the old run was told. */
export const goalFrom = ({ run }: Pick<Source, "run">, work: WorkRecord) =>
  typedGoalOf(work) || run.plan.goal;

/** What a new run from each step of an old one would take over. Nothing changes. */
export const startPlaces = Effect.fn("startPlaces")(function* ({
  runId,
}: CallInput<"startPlaces">) {
  const { workId } = yield* (yield* Store).run(runId);
  const { work, workflow } = yield* workToRun(workId, "press “Start from a step”");
  const source = yield* readSource(runId, workflow);
  const { run, runs, events } = source;
  const places = yield* Effect.forEach(run.plan.workflow.steps, ({ id }) => shown(source, id));
  const view = runView(run, events);
  const failed = view.state === "ended" ? failedStepOf(view)?.stepId : undefined;
  const told: StartPlaces = {
    number: nextNumber(runs),
    version: work.version,
    goal: goalFrom(source, work),
    places,
    recommended:
      places.find(({ stepId, canStart }) => canStart && stepId === failed)?.stepId ?? null,
  };
  return told;
});
