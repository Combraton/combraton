// "Branch from here" and "Redo this step": a second path that leaves the first one at a step.
import {
  capital,
  checkWorkflow,
  type Step,
  stepsAfter,
  thePath,
  type Workflow,
  givesUp,
} from "@combraton/drawing";
import type { CallInput, StepView } from "@combraton/drawing/views";
import { type NumberedRunEvent, RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schedule from "effect/Schedule";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { branchPoint, isPassed, startsIn } from "./branch-point.ts";
import { chatsToCopy } from "./chats-to-copy.ts";
import {
  cannotRun,
  fromRunner,
  mayBeMerged,
  notFound,
  notNow,
  runItAgain,
  wrongInput,
} from "./errors.ts";
import { refuseOtherMerged } from "./family.ts";
import { Following } from "./following.ts";
import { givenFor } from "./given.ts";
import { Live } from "./live.ts";
import { checkModels } from "./models.ts";
import { newRun, otherPathOf } from "./new-run.ts";
import { type Progress, stepOf } from "./progress.ts";
import { savedSetup } from "./project-setup.ts";
import { readLog } from "./read-log.ts";
import { folderNow, type RunPlan, type RunRecord } from "./records.ts";
import { eventsOf } from "./run-past.ts";
import { saveOnly } from "./start-run.ts";
import { Store } from "./store.ts";
import { saidBeforeIn, takenFrom } from "./from-first-path.ts";
import { isLast } from "./take-in.ts";
import { readEnd } from "./unread-end.ts";
import { progressOf } from "./view.ts";

type Input = CallInput<"branchFrom">;

/** The first path as it is now, with the step where the second one leaves it. */
export interface First {
  readonly run: RunRecord;
  readonly folder: string;
  readonly step: Step;
  readonly progress: Progress;
  readonly events: readonly NumberedRunEvent[];
}

/** The folder of a run that something new can begin from, while it is still there. */
export const folderToLeave = Effect.fnUntraced(function* (run: RunRecord) {
  const fs = yield* FileSystem.FileSystem;
  const folder = folderNow(run);
  if (folder !== null && (yield* fs.exists(folder).pipe(Effect.orElseSucceed(() => false)))) {
    return folder;
  }
  return yield* notNow("The folder of this run is gone, so nothing can start from it.", runItAgain);
});

const neverThere = "so another one could never go there";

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
      "Compare the two paths, or press “Start from a step” for a new run.",
    );
  }
  if (newest?.runId !== run.runId) {
    return yield* notNow(
      "There is a newer run of this work.",
      "Press “Start from a step”: that is a new run which goes on from this one.",
    );
  }
  const other = otherPathOf(run, runs);
  if (run.mergedAt !== null) {
    const name = capital(thePath[run.path]);
    return yield* notNow(`${name} is in your folder already, ${neverThere}.`, runItAgain);
  }
  if (run.seen.merging) return yield* mayBeMerged(thePath[run.path]);
  yield* refuseOtherMerged(run, neverThere);
  if (other) {
    return yield* other.folder === null
      ? notNow(
          "There is a new path already, but it has no folder yet.",
          "Let it go on, or end it and try again.",
        )
      : notNow("There is a new path already.", "Compare the two paths.");
  }
  return yield* folderToLeave(run);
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
    const taken = run.plan.reused.find(({ stepId }) => stepId === step.id);
    // Sent back by a loop, it was done here too.
    if (taken === undefined || !progress.steps.get(step.id)?.reused) return;
    if (run.plan.begunFrom !== undefined && !taken.inChat) {
      return yield* notNow(
        "This run took this step over from an older one, so it cannot be done again here.",
        "Open that run and press “Start from a step” there, or choose “Branch from here”.",
      );
    }
    return yield* notNow(
      "This step is your own chat, so it cannot be done again here.",
      "Choose “Branch from here” to try what follows in another way.",
    );
  }
  if (!isPassed(progress, step.id)) {
    return yield* notNow(
      "This step did not come to a good end, so nothing can go on from it.",
      "Choose “Redo this step”.",
    );
  }
  if (isEndedBy(step, events)) {
    return yield* notNow(
      "Your answer here ended the run, so nothing goes on from it.",
      "Choose “Redo this step”.",
    );
  }
  if (stepsAfter(progress.workflow, step.id).size > 0) return;
  return yield* notNow("Nothing comes after this step.", "Choose “Redo this step”.");
});

/** The drawing of the second path: the same one, unless the step is done again otherwise. */
const workflowFor = Effect.fnUntraced(function* ({ run, step }: First, { by, kind }: Input) {
  const { workflow } = run.plan;
  if (by === null) return workflow;
  if (kind !== "redo" || (step.kind !== "agent" && step.kind !== "review")) {
    return yield* wrongInput(
      "Another agent can only do a step again that an agent did.",
      "Choose the step of an agent, then “Redo this step”.",
    );
  }
  const { model: _model, effort: _effort, ...same } = step;
  const { agent, model, effort } = by;
  const changed = {
    ...same,
    agent,
    ...(model === null ? {} : { model }),
    ...(effort === undefined ? {} : { effort }),
  };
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

/** The events of a step that starts are read a moment after it did. */
const WAIT = Schedule.spaced("100 millis");

const readFirst = Effect.fnUntraced(function* (runId: string, stepId: string) {
  const run = yield* readEnd(yield* (yield* Store).run(runId));
  const folder = yield* checkRun(run);
  const events = yield* eventsOf(run);
  const { progress } = progressOf(run, events);
  const step = stepOf(progress, stepId);
  if (step === undefined) return yield* notFound("step");
  const first: First = { run, folder, step, progress, events };
  return first;
});

/** From here on a step can write into the folder. */
const isStart = ({ event }: NumberedRunEvent) =>
  event.type === "stepStarting" || event.type === "stepStarted" || event.type === "agentRestarted";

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
    // The log and not the saved run, which hears of a start a moment later. After an end nothing
    // starts, and the saved run does not hear of one at all when it was ended in a trouble.
    const now = yield* readLog(input.runId).pipe(Effect.catchTags({ RunnerError: fromRunner }));
    const isOver = now.slice(-1).some(isLast);
    const unseen = now.slice(first.run.eventsSeen);
    if (unseen.some(isStart) && !isOver) return null;
    const next = startsIn(unseen).find((start) => start.files !== null);
    // What a step did that the server never heard of is not in the files from before its start.
    return { first, files: next?.files ?? saved, kept, saidBefore };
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
    const { run, step, events } = first;
    // It is the new path of this run, and not itself a run from a step of an older one. The person
    // starts it, and no schedule.
    const { begunFrom: _begunFrom, dueAt: _dueAt, ...planned } = run.plan;
    const workflow = yield* workflowFor(first, input);
    const note = yield* noteFor(workflow, step, input);
    const given = yield* givenFor(run, events, step, input);
    const runId = yield* (yield* SecureRandom.SecureRandom).uuidV4();
    // As the project says now: the person presses now, and not when the first path began.
    const setup = yield* savedSetup(planned.projectId);
    const plan: RunPlan = {
      ...planned,
      ...(setup && { setup }),
      runId,
      workflow,
      saidBefore,
      note,
      continueChats: chatsToCopy(first, { workflow, kept, kind: input.kind, given }),
      ...(given === undefined ? {} : { given }),
      ...takenFrom(first, { files, kept }),
    };
    const { stepId, kind } = input;
    const branchedFrom = { runId: run.runId, stepId, kind, note: input.note.trim() };
    yield* checkModels(plan, kind === "redo" ? stepId : null);
    yield* saveOnly(yield* newRun({ workId, path: "second", branchedFrom, plan }));
    yield* following.launch(runId);
    yield* (yield* Live).refresh(workId);
    return { runId };
  });
  return yield* following.oneByOne(workId)(start);
});
