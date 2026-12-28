import {
  checkWorkflow,
  doneFirst,
  fillBlanks,
  problemsWithValues,
  type Workflow,
} from "@combraton/drawing";
import {
  CallError,
  type CallInput,
  type RequestAnswer,
  type RunView,
} from "@combraton/drawing/views";
import { DrawingRuns } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as SecureRandom from "effect/crypto/SecureRandom";

import {
  cannotRun,
  fromRunner,
  isBeingDrawn,
  mayBeMerged,
  notFound,
  notNow,
  wrongInput,
} from "./errors.ts";
import { fits, readyOne } from "./given-answer.ts";
import { Following } from "./following.ts";
import { untilRead } from "./going-on.ts";
import { askToEnd } from "./unread-end.ts";
import { fromChat } from "./from-chat.ts";
import { goalNow } from "./goal-now.ts";
import { goalOf } from "./goal.ts";
import { Live } from "./live.ts";
import { checkModels } from "./models.ts";
import { newRun } from "./new-run.ts";
import { folderToRunIn, savedSetup } from "./project-setup.ts";
import type { RunPlan, WorkRecord } from "./records.ts";
import { Store } from "./store.ts";
import { runView } from "./view.ts";

/** The drawing with its blanks filled, when it can run like that. */
const workflowToRun = Effect.fnUntraced(function* ({ workflow, values }: WorkRecord) {
  if (workflow === null) {
    return yield* cannotRun("There is no drawing yet.", "Draw the steps first.");
  }
  // As it is drawn, and once more with the person's words in it: these become part of the commands.
  const drawn = checkWorkflow(workflow, "person").problems;
  const problem = [...drawn, ...problemsWithValues(workflow, values)].find(
    ({ level }) => level === "mustFix",
  );
  if (problem) return yield* cannotRun(problem.text, "Mend this in the drawing, then press Run.");
  return fillBlanks(workflow, values);
});

/** Whether a run can start in this project at all, and whether the person was asked how. */
const checkProject = Effect.fnUntraced(function* (projectId: string) {
  const folder = yield* folderToRunIn(projectId, "press Run");
  if ((yield* savedSetup(projectId)) === null) {
    return yield* new CallError({
      reason: "setupNeeded",
      message: "Combraton does not know yet how to get a new folder of this project ready.",
      nextAction: "Say which command prepares it and which files may be copied.",
    });
  }
  return folder;
});

/** Whether a run is one of this drawing. The card of a chat has the agent of the chat there. */
const isOf = ({ workflow, reused: [chat] }: RunPlan, drawn: Workflow) => {
  if (chat === undefined) return Equal.equals(workflow, drawn);
  const { stepId } = chat;
  const steps = doneFirst(drawn, stepId).steps.map((step) =>
    step.id === stepId ? (workflow.steps.find(({ id }) => id === stepId) ?? step) : step,
  );
  return Equal.equals(workflow, { ...drawn, steps });
};

// What a run keeps of how its drawing came to be.
const writtenIn = ({ written, startedFromChat }: WorkRecord) => ({
  ...(written && { wroteBefore: written }),
  beganInChat: startedFromChat !== null,
});

// Read from the chat anew, where the work is a drawing of one. The run keeps it.
const goalToRun = Effect.fnUntraced(function* (work: WorkRecord) {
  const goal = yield* goalNow(work);
  if (goal !== null) return goalOf({ ...work, goal });
  return yield* notNow(
    "What you asked in the chat could not be read, so the agents would not know the goal.",
    "Press Run again in a moment.",
  );
});

/**
 * Starts a run of the drawing that the person looked at, unless it is another one by now. A second
 * click gives the run of the first one.
 */
export const startRun = Effect.fn("startRun")(function* (input: CallInput<"startRun">) {
  const { workId, seen } = input;
  const store = yield* Store;
  const following = yield* Following;
  const start = Effect.gen(function* () {
    const work = yield* store.work(workId);
    if (work.archived) {
      return yield* notNow("This work is in the archive.", "Unarchive it first.");
    }
    if (work.drawingState === "drawing") return yield* isBeingDrawn();
    if (work.version !== seen) {
      return yield* notNow(
        "This drawing has changed since you looked at it.",
        "Look at it again, then press Run.",
      );
    }
    const workflow = yield* workflowToRun(work);
    const open = (yield* store.runsOf(workId)).filter(({ endedAt }) => endedAt === null);
    const same = open.find(({ path, plan }) => path === "first" && isOf(plan, workflow));
    if (same) {
      yield* following.carryOn(same.runId);
      return { runId: same.runId };
    }
    if (open.some(({ path }) => path === "second")) {
      return yield* notNow(
        "The new path of this work is still open.",
        "Wait for its end, or end it. Then start a new run.",
      );
    }
    if (open.length > 0) {
      return yield* notNow(
        "This work is running already, with the drawing from before your change.",
        "Wait until that run is finished, or end it.",
      );
    }
    const projectFolder = yield* checkProject(work.projectId);
    // Before the answer of the chat: a message that comes in between then finds it at work.
    const goal = yield* goalToRun(work);
    const begun = yield* Effect.tap(fromChat(work, workflow), (plan) => checkModels(plan));
    const runId = yield* (yield* SecureRandom.SecureRandom).uuidV4();
    const about = { runId, projectId: work.projectId, projectFolder, goal, note: null };
    const plan = { ...begun, ...about, ...writtenIn(work) };
    yield* store.addRun(yield* newRun({ workId, path: "first", branchedFrom: null, plan }));
    // Getting the folder ready can take minutes, so the page gets its answer before that.
    yield* following.launch(runId);
    yield* (yield* Live).refresh(workId);
    return { runId };
  });
  return yield* following.oneByOne(workId)(start);
});

/** A run that has not ended, with what the page shows of it. */
const openRun = Effect.fnUntraced(function* (runId: string) {
  const run = yield* (yield* Store).run(runId);
  if (run.endedAt !== null) {
    return yield* notNow("This run has ended.", "Start a new run if you want to go on.");
  }
  const view: RunView = run.view ?? runView(run, []);
  return { run, view };
});

/** Hands the person's answer to the step that waits for it. */
export const answer = Effect.fn("answer")(function* (input: {
  readonly runId: string;
  readonly requestId: string;
  readonly answer: RequestAnswer;
}) {
  const { view } = yield* openRun(input.runId);
  const request = view.requests.find(({ requestId }) => requestId === input.requestId);
  if (!request) {
    return yield* notNow(
      "This was answered already, or nobody asks it any more.",
      "Look at the drawing again.",
    );
  }
  if (request.kind === "agentQuestion" && request.answers === undefined) {
    return yield* wrongInput("The agent asks this in its chat.", "Open the chat and answer there.");
  }
  const given = readyOne(request, input.answer);
  if (!fits(request, given)) {
    return yield* wrongInput("This answer does not fit the question.", "Pick one of the answers.");
  }
  yield* (yield* DrawingRuns).answer({ ...input, answer: given }).pipe(Effect.catch(fromRunner));
  return {};
});

/** From now on the person is asked again for a command that they had allowed for the run. */
export const takeBackPermission = Effect.fn("takeBackPermission")(function* (input: {
  readonly runId: string;
  readonly requestId: string;
}) {
  yield* openRun(input.runId);
  yield* (yield* DrawingRuns).takeBackPermission(input).pipe(Effect.catch(fromRunner));
  return {};
});

/** Stops one step. The run pauses there, and the person decides how it goes on. */
export const stopStep = Effect.fn("stopStep")(function* (input: {
  readonly runId: string;
  readonly stepId: string;
}) {
  const { view } = yield* openRun(input.runId);
  const step = view.steps.find(({ stepId }) => stepId === input.stepId);
  if (!step) return yield* notFound("step");
  if (step.state !== "working" && step.state !== "needsYou") {
    return yield* notNow("This step is not at work, so there is nothing to stop.");
  }
  yield* (yield* DrawingRuns).stopStep(input).pipe(Effect.catch(fromRunner));
  return {};
});

/** Goes on after a pause, also after one that the server itself had to make. */
export const continueRun = Effect.fn("continueRun")(function* (input: {
  readonly runId: string;
  readonly redo: boolean;
  readonly note: string;
}) {
  const following = yield* Following;
  const goOn = Effect.gen(function* () {
    const { run, view } = yield* openRun(input.runId);
    if (run.mergedAt !== null) {
      return yield* notNow(
        "This path is in your folder already, so it does not go on.",
        "Start a new run to go on from your files as they are now.",
      );
    }
    if (run.seen.merging) return yield* mayBeMerged(run.path);
    if (!view.pause) return yield* notNow("This run is not paused.");
    if (!view.pause.actions.includes(input.redo ? "redo" : "continue")) {
      return yield* notNow("The run cannot go on like this.", "Pick one of the buttons there.");
    }
    if (run.trouble !== null) return yield* following.launch(input.runId);
    yield* (yield* DrawingRuns).continueRun(input).pipe(Effect.catch(fromRunner));
  });
  const { workId } = yield* (yield* Store).run(input.runId);
  yield* following.evenUnread(workId)(goOn);
  return {};
});

/** Ends a run that stands in trouble because its log could not be read. */
const endUnread = Effect.fnUntraced(function* (runId: string) {
  const following = yield* Following;
  const how = yield* askToEnd(runId);
  // The log is there again, and has the end too.
  if (how === "over") return yield* following.launch(runId);
  yield* following.end(runId, how === "unread");
});

/** Gives a run up. Its receipt stays, and its folder until the person removes it. Ending it twice is fine. */
export const endRun = Effect.fn("endRun")(function* ({ runId }: { readonly runId: string }) {
  const store = yield* Store;
  const following = yield* Following;
  const { workId } = yield* store.run(runId);
  const end = Effect.gen(function* () {
    const { seen, trouble } = yield* store.run(runId);
    if (seen.goingOn && trouble !== null) return yield* endUnread(runId);
    yield* untilRead(workId, runId);
    const run = yield* store.run(runId);
    if (run.endedAt !== null) return;
    // Before its folder is ready, the runner has never heard of a run.
    if (run.folder === null) return yield* following.end(runId);
    const runs = yield* DrawingRuns;
    if (run.trouble === null) {
      // "notNow" means that it has just come to its end by itself.
      return yield* runs
        .endRun(runId)
        .pipe(Effect.catch((error) => (error.why === "notNow" ? Effect.void : fromRunner(error))));
    }
    // Only when the runner does not have it any more may the server say that it has ended.
    yield* runs
      .endRun(runId)
      .pipe(
        Effect.catch((error) =>
          error.why === "notFound" || error.why === "notNow" ? Effect.void : fromRunner(error),
        ),
      );
    yield* following.end(runId);
  });
  yield* following.evenUnread(workId)(end);
  return {};
});
