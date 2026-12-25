// "Branch from here" and "Redo this step": a second path that leaves the first one at a step.
import {
  type AgentStep,
  capital,
  checkWorkflow,
  type Step,
  stepsAfter,
  thePath,
  type Workflow,
  givesUp,
} from "@combraton/drawing";
import type { CallInput, StepView } from "@combraton/drawing/views";
import { type NumberedRunEvent, RunFolders, type RunInput, saidIn } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schedule from "effect/Schedule";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { branchPoint, isPassed } from "./branch-point.ts";
import { cannotRun, fromRunner, mayBeMerged, notFound, notNow, wrongInput } from "./errors.ts";
import { Following } from "./following.ts";
import { Live } from "./live.ts";
import { checkModels } from "./models.ts";
import { newRun, otherPathOf } from "./new-run.ts";
import { type Progress, stepOf } from "./progress.ts";
import { folderNow, type RunPlan, type RunRecord } from "./records.ts";
import { endedRounds, eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";
import { reusedSteps, takenEvents } from "./from-first-path.ts";
import { progressOf } from "./view.ts";

type Input = CallInput<"branchFrom">;

/** The first path as it is now, with the step where the second one leaves it. */
interface First {
  readonly run: RunRecord;
  readonly folder: string;
  readonly step: Step;
  readonly progress: Progress;
  readonly events: readonly NumberedRunEvent[];
}

/** Whether a second path may start from this run at all. At most one may, and it can be merged. */
export const checkRun = Effect.fnUntraced(function* (run: RunRecord) {
  const store = yield* Store;
  const runs = yield* store.runsOf(run.workId);
  if ((yield* store.work(run.workId)).archived) {
    return yield* notNow("This work is in the archive.", "Unarchive it first.");
  }
  const newest = runs.findLast(({ path }) => path === "first");
  if (run.path === "second") {
    return yield* notNow(
      "This is the new path already, and there can be only two.",
      "Compare the two paths, or start a new run.",
    );
  }
  if (newest?.runId !== run.runId) {
    return yield* notNow("There is a newer run of this work.", "Try another way from that one.");
  }
  const other = otherPathOf(run, runs);
  const merged = [run, other].find((one) => one !== undefined && one.mergedAt !== null);
  if (merged) {
    return yield* notNow(
      `${capital(thePath[merged.path])} is in your folder already, so another one could never go there.`,
      "Start a new run to go on from your files as they are now.",
    );
  }
  if (run.seen.merging) return yield* mayBeMerged(run.path);
  if (other) {
    return yield* other.folder === null
      ? notNow(
          "There is a new path already, but it has no folder yet.",
          "Let it go on, or end it and try again.",
        )
      : notNow("There is a new path already.", "Compare the two paths.");
  }
  const fs = yield* FileSystem.FileSystem;
  const folder = folderNow(run);
  if (folder !== null && (yield* fs.exists(folder).pipe(Effect.orElseSucceed(() => false)))) {
    return folder;
  }
  return yield* notNow(
    "The folder of this run is gone, so nothing can start from it.",
    "Start a new run.",
  );
});

/** Whether the person ended the run with their last answer to this question. */
const isEndedBy = (step: Step, events: readonly NumberedRunEvent[]) => {
  const last = events.findLast(
    ({ event }) => event.type === "answered" && event.stepId === step.id,
  )?.event;
  if (step.kind !== "question" || last?.type !== "answered") return false;
  return last.answer.kind === "choose" && givesUp(step.answers, step.answers[last.answer.index]);
};

/** Whether the second path can leave the first one at this step. */
export const checkStep = Effect.fnUntraced(function* (first: First, { kind }: Pick<Input, "kind">) {
  const { run, step, progress, events } = first;
  const state: StepView["state"] = progress.steps.get(step.id)?.state ?? "waiting";
  if (state === "waiting") return yield* notNow("This step has not run yet.", "Wait for its end.");
  if (state === "working" || state === "needsYou") {
    return yield* notNow("This step is still at work.", "Wait for its end, or stop it first.");
  }
  if (kind === "redo") {
    if (!run.plan.reused.some(({ stepId }) => stepId === step.id)) return;
    return yield* notNow(
      "This step is your own chat, so it cannot be done again here.",
      'Choose "Branch from here" to try what follows in another way.',
    );
  }
  if (!isPassed(progress, step.id)) {
    return yield* notNow(
      "This step did not come to a good end, so nothing can go on from it.",
      'Choose "Redo this step".',
    );
  }
  if (isEndedBy(step, events)) {
    return yield* notNow(
      "Your answer here ended the run, so nothing goes on from it.",
      'Choose "Redo this step".',
    );
  }
  if (stepsAfter(progress.workflow, step.id).size > 0) return;
  return yield* notNow("Nothing comes after this step.", 'Choose "Redo this step".');
});

/** The drawing of the second path: the same one, unless another agent does the step again. */
const workflowFor = Effect.fnUntraced(function* ({ run, step }: First, { by, kind }: Input) {
  const { workflow } = run.plan;
  if (by === null) return workflow;
  if (kind !== "redo" || (step.kind !== "agent" && step.kind !== "review")) {
    return yield* wrongInput(
      "Another agent can only do a step again that an agent did.",
      'Choose the step of an agent, then "Redo this step".',
    );
  }
  const { model: _before, ...same } = step;
  const changed = { ...same, agent: by.agent, ...(by.model === null ? {} : { model: by.model }) };
  const steps = workflow.steps.map((one) => (one.id === step.id ? changed : one));
  const checked = checkWorkflow({ ...workflow, steps }, "person");
  const problem = checked.problems.find(({ level }) => level === "mustFix");
  if (problem) return yield* cannotRun(problem.text, "Pick another agent.");
  return { ...workflow, steps };
});

/** Who is told the note as an answer to them: the step that is done again, or the next agents. */
const readersOf = (workflow: Workflow, step: Step, kind: Input["kind"]): readonly string[] => {
  if (kind === "redo" && "agent" in step) return [step.id];
  const next = new Set<string>();
  const find = (id: string) => {
    for (const one of workflow.steps) {
      if (!one.after.includes(id)) continue;
      if ("agent" in one) next.add(one.id);
      else find(one.id);
    }
  };
  find(step.id);
  return [...next];
};

const noteFor = Effect.fnUntraced(function* (workflow: Workflow, step: Step, input: Input) {
  const text = input.note.trim();
  if (text === "") return null;
  const stepIds = readersOf(workflow, step, input.kind);
  if (stepIds.length > 0) return { stepIds, text };
  return yield* wrongInput(
    "No agent works after this step, so nobody would read your note.",
    "Leave the note empty, or choose an earlier step.",
  );
});

const isAgentStep = (step: Step | undefined): step is AgentStep => step?.kind === "agent";

/** The agents that go on in a copy of a chat of the first path. A review always looks anew. */
const chatsToCopy = (
  { run, step, progress, events }: First,
  {
    workflow,
    kept,
    kind,
  }: Pick<Input, "kind"> & {
    readonly workflow: Workflow;
    readonly kept: readonly string[];
  },
): RunInput["continueChats"] => {
  // Without a saved place, the chat may hold what was said later. Then the results go as text.
  const pointOf = (stepId: string) => {
    const saved = events
      .map(({ event }) => event)
      .findLast((event) => event.type === "stepEnded" && event.stepId === stepId);
    if (saved?.type === "stepEnded") return saved.savePoint ?? undefined;
    const isTaken = run.plan.reused.some((one) => one.stepId === stepId);
    if (!isTaken) return undefined;
    return run.plan.continueChats.find((one) => one.stepId === stepId)?.from;
  };
  return workflow.steps.flatMap((one) => {
    const before = stepOf(progress, one.id);
    // A loop can send the work back to an agent whose result was taken over.
    if (kept.includes(one.id)) {
      const from = "agent" in one ? pointOf(one.id) : undefined;
      return from ? [{ stepId: one.id, from }] : [];
    }
    const goesOn =
      kind === "branch" && one.after.includes(step.id) && isAgentStep(one) && isAgentStep(step);
    if (goesOn && one.agent === step.agent) {
      const from = pointOf(step.id);
      return from ? [{ stepId: one.id, from }] : [];
    }
    const isSame = "agent" in one && before && "agent" in before && one.agent === before.agent;
    return isSame ? run.plan.continueChats.filter(({ stepId }) => stepId === one.id) : [];
  });
};

/** The events of a step that starts are read a moment after it did. */
const WAIT = Schedule.spaced("100 millis");

const readFirst = Effect.fnUntraced(function* (runId: string, stepId: string) {
  const run = yield* (yield* Store).run(runId);
  const folder = yield* checkRun(run);
  const events = yield* eventsOf(run);
  const { progress } = progressOf(run, events);
  const step = stepOf(progress, stepId);
  if (step === undefined) return yield* notFound("step");
  const first: First = { run, folder, step, progress, events };
  return first;
});

/**
 * What was said before the second path left the first one. A step that is done again hears all that was
 * said to itself, also later: nothing that the person asked of it may get lost.
 */
const saidBeforeIn = ({ run, folder, events }: First, { stepId, kind }: Input, until: number) => {
  const input = { ...run.plan, folder };
  const before = saidIn(
    input,
    events.filter(({ number }) => number < until),
  );
  return saidIn(input, events).filter(
    ({ to }, at) => at < before.length || (kind === "redo" && to.includes(stepId)),
  );
};

/**
 * The files at the place where the second path begins. When no step has started since, they are
 * saved now, and it is made sure that none started meanwhile.
 */
const placeIn = Effect.fnUntraced(function* (input: Input) {
  const read = readFirst(input.runId, input.stepId);
  const look = Effect.gen(function* () {
    const first = yield* read;
    yield* checkStep(first, input);
    const { files, kept, saidUntil } = branchPoint(first.progress, first.events, input);
    const saidBefore = saidBeforeIn(first, input, saidUntil);
    if (files !== null) return { first, files, kept, saidBefore };
    const isMoving = first.run.endedAt === null && first.run.view?.state === "running";
    if (isMoving) return null;
    const saved = yield* (yield* RunFolders).save(first.folder).pipe(Effect.catch(fromRunner));
    const { run } = yield* read;
    return run.eventsSeen === first.run.eventsSeen
      ? { first, files: saved, kept, saidBefore }
      : null;
  });
  const found = yield* look.pipe(
    Effect.repeat({ while: (place) => place === null, times: 50, schedule: WAIT }),
  );
  return found ?? (yield* notNow("The next step starts just now.", "Try again in a moment."));
});

/** Starts a second path from a step of the first one, which stays as it is. */
export const branchFrom = Effect.fn("branchFrom")(function* (input: Input) {
  const store = yield* Store;
  const following = yield* Following;
  const { workId } = yield* store.run(input.runId);
  const start = Effect.gen(function* () {
    const { first, files, kept, saidBefore } = yield* placeIn(input);
    const { run, step, progress, events } = first;
    const workflow = yield* workflowFor(first, input);
    const note = yield* noteFor(workflow, step, input);
    const runId = yield* (yield* SecureRandom.SecureRandom).uuidV4();
    const plan: RunPlan = {
      ...run.plan,
      runId,
      workflow,
      saidBefore,
      note,
      reused: reusedSteps(run, progress, events, kept),
      continueChats: chatsToCopy(first, { workflow, kept, kind: input.kind }),
      taken: { files, events: takenEvents(events, endedRounds(run, events), kept) },
    };
    const { stepId, kind } = input;
    const branchedFrom = { runId: run.runId, stepId, kind, note: input.note.trim() };
    yield* checkModels(plan, kind === "redo" ? stepId : null);
    yield* store.addRun(yield* newRun({ workId, path: "second", branchedFrom, plan }));
    yield* following.launch(runId);
    yield* (yield* Live).refresh(workId);
    return { runId };
  });
  return yield* following.oneByOne(workId)(start);
});
