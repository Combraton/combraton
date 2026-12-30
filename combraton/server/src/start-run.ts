// Starts a run of a drawing, the first one and every one after it.
import { checkWorkflow, fillBlanks, problemsWithValues, type Workflow } from "@combraton/drawing";
import { CallError, type CallInput } from "@combraton/drawing/views";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import type * as SqlClient from "effect/sql/SqlClient";

import type { AppClock } from "./app-clock.ts";
import { cannotRun, isBeingDrawn, notNow } from "./errors.ts";
import { Following } from "./following.ts";
import { fromChat } from "./from-chat.ts";
import { goalNow } from "./goal-now.ts";
import { goalOf } from "./goal.ts";
import { Live } from "./live.ts";
import { checkModels } from "./models.ts";
import { asInRun, newRun, nextNumber, numberedRuns } from "./new-run.ts";
import { folderToRunIn, savedSetup } from "./project-setup.ts";
import type { RunPlan, RunRecord, WorkRecord } from "./records.ts";
import { refuseUnseen } from "./still-at-work.ts";
import { Store } from "./store.ts";

/** The button that the person pressed, for the sentences that say what to do before they press it again. */
export type Press =
  | "press Run"
  | "press “Run it again”"
  | "press “Start from a step”"
  | "switch the schedule on";

/** The drawing with its blanks filled, when it can run like that. */
const workflowToRun = Effect.fnUntraced(function* ({ workflow, values }: WorkRecord, press: Press) {
  if (workflow === null) {
    return yield* cannotRun("There is no drawing yet.", "Draw the steps first.");
  }
  // As it is drawn, and once more with the person's words in it: these become part of the commands.
  const drawn = checkWorkflow(workflow, "person").problems;
  const problem = [...drawn, ...problemsWithValues(workflow, values)].find(
    ({ level }) => level === "mustFix",
  );
  if (problem) return yield* cannotRun(problem.text, `Mend this in the drawing, then ${press}.`);
  return fillBlanks(workflow, values);
});

/**
 * Whether a run can start in this project at all, and whether the person was asked how. It gives the
 * folder of the project, and what gets a new folder ready, both as they are now.
 */
export const checkProject = Effect.fnUntraced(function* (projectId: string, press: Press) {
  const projectFolder = yield* folderToRunIn(projectId, press);
  const setup = yield* savedSetup(projectId);
  if (setup === null) {
    return yield* new CallError({
      reason: "setupNeeded",
      message: "Combraton does not know yet how to get a new folder of this project ready.",
      nextAction: "Say which command prepares it and which files may be copied.",
    });
  }
  return { projectFolder, setup };
});

// What a run keeps of how its drawing came to be.
const writtenIn = ({ written, startedFromChat }: WorkRecord) => ({
  ...(written && { wroteBefore: written }),
  beganInChat: startedFromChat !== null,
});

/** The goal of the next run. Of a drawing of a chat it is read there anew, and the run keeps it. */
export const goalToRun = Effect.fnUntraced(function* (work: WorkRecord, press: Press) {
  const goal = yield* goalNow(work);
  if (goal !== null) return goalOf({ ...work, goal });
  return yield* notNow(
    "What you asked in the chat could not be read, so the agents would not know the goal.",
    `Wait a moment, then ${press}.`,
  );
});

/** A work whose drawing can run now, and that drawing. With `seen`, only the one the person saw. */
export const workToRun = Effect.fnUntraced(function* (workId: string, press: Press, seen?: number) {
  const work = yield* (yield* Store).work(workId);
  if (work.archived) {
    return yield* notNow("This work is in the archive.", "Unarchive it first.");
  }
  if (work.drawingState === "drawing") return yield* isBeingDrawn();
  if (seen !== undefined && work.version !== seen) {
    return yield* notNow(
      "This drawing has changed since you looked at it.",
      `Look at it again, then ${press}.`,
    );
  }
  return { work, workflow: yield* workflowToRun(work, press) };
});

/** Only one run of a work can go on at a time, with its new path. */
export const refuseOpenRun = Effect.fnUntraced(function* (
  runs: readonly RunRecord[],
  workflow: Workflow,
) {
  const open = runs.filter(({ endedAt }) => endedAt === null);
  if (open.some(({ path }) => path === "second")) {
    return yield* notNow(
      "The new path of this work is still open.",
      "Wait until that path is finished, or end it.",
    );
  }
  const [first] = open;
  if (first === undefined) return;
  const isOlder = !Equal.equals(first.plan.workflow, asInRun(first.plan, workflow));
  return yield* notNow(
    `This work is running already${isOlder ? ", with the drawing from before your change" : ""}.`,
    "Wait until that run is finished, or end it.",
  );
});

/** A question can stand open while another run came and went, in a second window for example. */
export const refuseOtherNumber = Effect.fnUntraced(function* (
  runs: readonly RunRecord[],
  number: number,
  press: Press,
) {
  if (nextNumber(runs) === number) return;
  return yield* notNow(
    "Another run of this work was started since you were asked.",
    `Look at its runs, then ${press}.`,
  );
});

/** The open run that a click started which showed this number. A second click gives that one again. */
export const startedAs = (
  runs: readonly RunRecord[],
  number: number,
  isSame: (run: RunRecord) => boolean,
) =>
  numberedRuns(runs).find(
    (one) => one.number === number && one.run.endedAt === null && isSame(one.run),
  )?.run;

type Beside = Effect.Effect<void, CallError, AppClock | SqlClient.SqlClient>;

/**
 * Saves a new run if no other one of its work is open. For a new path that is any but its first one.
 * `beside` is saved in one go with it: both are there afterwards, or none.
 */
export const saveOnly = Effect.fnUntraced(function* (run: RunRecord, beside: Beside = Effect.void) {
  const store = yield* Store;
  const mine = [run.runId, run.branchedFrom?.runId];
  const save = Effect.gen(function* () {
    // Saved before it looks: from then on no second server on the same data can save another one.
    yield* store.addRun(run);
    const others = (yield* store.runsOf(run.workId)).filter(({ runId }) => !mine.includes(runId));
    yield* refuseOpenRun(others, run.plan.workflow);
    yield* beside;
  });
  yield* store.inOneGo(save);
});

type About = Omit<RunPlan, "runId" | "projectId" | "projectFolder" | "note"> &
  Partial<Pick<RunPlan, "projectFolder">>;

/**
 * Saves a new run of a work and brings it to the runner. No agent of an older one is at work then. It
 * keeps the folder of the project and what gets a new folder ready as they are now, unless `about`
 * has those that the person agreed to. `beside` is saved in one go with the run.
 */
export const beginRun = Effect.fnUntraced(function* (
  work: WorkRecord,
  about: About,
  press: Press,
  beside: (runId: string) => Beside = () => Effect.void,
) {
  const { workId, projectId } = work;
  yield* refuseUnseen(workId);
  const now = yield* checkProject(projectId, press);
  yield* checkModels(about);
  const runId = yield* (yield* SecureRandom.SecureRandom).uuidV4();
  const plan = { ...now, ...about, runId, projectId, note: null, ...writtenIn(work) };
  yield* saveOnly(
    yield* newRun({ workId, path: "first", branchedFrom: null, plan }),
    beside(runId),
  );
  // Getting the folder ready can take minutes, so the page gets its answer before that.
  yield* (yield* Following).launch(runId);
  yield* (yield* Live).refresh(workId);
  return { runId };
});

// The goal of a chat can become another one while the number of the drawing stays.
const refuseOtherGoal = Effect.fnUntraced(function* (
  goal: string,
  shown: string | undefined,
  press: Press,
) {
  if (shown === undefined || shown === goal) return;
  return yield* notNow(
    "The goal has changed since you looked at it.",
    `Look at it again, then ${press}.`,
  );
});

/** What is said when somebody wants one more run of a work that never ran. */
export const hasNotRun = () => notNow("This work has not run yet.", "Press Run for its first run.");

/**
 * Starts a run of the drawing that the person looked at, unless it is another one by now. A second
 * click gives the run of the first one. The first run of a work has the number 1.
 */
const start = Effect.fnUntraced(function* (
  { workId, seen, number, goal: shown }: CallInput<"runAgain">,
  isAgain: boolean,
) {
  const following = yield* Following;
  const press = isAgain ? "press “Run it again”" : "press Run";
  const one = Effect.gen(function* () {
    const { work, workflow } = yield* workToRun(workId, press, seen);
    const runs = yield* (yield* Store).runsOf(workId);
    const same = startedAs(
      runs,
      number,
      ({ plan }) =>
        plan.begunFrom === undefined && Equal.equals(plan.workflow, asInRun(plan, workflow)),
    );
    if (same) {
      yield* following.carryOn(same.runId);
      return { runId: same.runId };
    }
    yield* refuseOpenRun(runs, workflow);
    if (isAgain && runs.length === 0) return yield* hasNotRun();
    if (!isAgain && runs.length > 0) {
      return yield* notNow("This work has run already.", "Press “Run it again” for another run.");
    }
    yield* refuseOtherNumber(runs, number, press);
    // Before the answer of the chat: a message that comes in between then finds it at work.
    const goal = yield* goalToRun(work, press);
    yield* refuseOtherGoal(goal, shown, press);
    return yield* beginRun(work, { ...(yield* fromChat(work, workflow, press)), goal }, press);
  });
  return yield* following.oneByOne(workId)(one);
});

/** The first run of a work. */
export const startRun = Effect.fn("startRun")((input: CallInput<"startRun">) =>
  start({ ...input, number: 1 }, false),
);

/** One more run from the first step. Only a person asks for it, as `onlyAPerson.ts` of the app says. */
export const runAgain = Effect.fn("runAgain")((input: CallInput<"runAgain">) => start(input, true));
