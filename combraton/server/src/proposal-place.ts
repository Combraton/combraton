// The drawing that a proposal changes, as it is at this moment: that of a run, or the one of the work,
// before its first run or for the next one.
import { checkWorkflow, type Problem, type Workflow } from "@combraton/drawing";
import type { PressOfProposal } from "@combraton/drawing/views";
import { planEventFor } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { noneGoesOn, openForChange, refuseWorkers } from "./change-plan.ts";
import { cannotRun, fromRunner, isBeingDrawn, notNow } from "./errors.ts";
import { followRun } from "./follow-run.ts";
import { goalOf } from "./goal.ts";
import { checkModels } from "./models.ts";
import { answersAfter } from "./proposal-answers.ts";
import type { RunRecord, WorkRecord } from "./records.ts";
import type { ProposalRecord } from "./store-proposals.ts";
import { Store } from "./store.ts";

/** Where a proposal belongs: to a run, or to the drawing of the work, which the next run takes. */
export interface Target {
  readonly workId: string;
  readonly runId: string | null;
  /** The newest run of the work when it was proposed, or `null` when there was none. */
  readonly lastRunId: string | null;
}

/** The drawing of now, and what may become of it. */
export interface Place {
  readonly on: PressOfProposal["on"];
  readonly now: Workflow;
  /** The answers in its blanks. A run has them in its texts already. */
  readonly values: Readonly<Record<string, string>>;
  /** The number that a change has to name. */
  readonly number: number;
  readonly begun: readonly string[];
  /** The work now, and as it is once this drawing is applied: `done` is what is taken back by it. */
  readonly work: WorkRecord;
  readonly workWith: (workflow: Workflow, done: ProposalRecord["done"]) => WorkRecord;
}

/** What the person can do when a proposal does not fit any more. */
export const askAgain = "Ask the agent in the chat again, or discard this proposal.";

const mustFix = (workflow: Workflow, author: "agent" | "person") =>
  checkWorkflow(workflow, author).problems.filter(({ level }) => level === "mustFix");

/** What is wrong with a drawing and with none of those `before`. */
export const newProblems = (
  before: readonly Workflow[],
  after: Workflow,
  author: "agent" | "person",
): readonly Problem[] => {
  const known = before.flatMap((one) => mustFix(one, author));
  return mustFix(after, author).filter(
    (problem) => !known.some((other) => Equal.equals(problem, other)),
  );
};

/** The steps of a drawing that are not the same in another one. */
export const otherSteps = (before: Workflow, after: Workflow) =>
  after.steps.filter((step) => !before.steps.some((old) => Equal.equals(old, step)));

// Who types no goal has it in the first blank, or in the name. An agent must not write it for them, also
// not for the next run: "Run it again" takes the goal of the work.
const refuseOtherGoal = Effect.fnUntraced(function* (work: WorkRecord, next: WorkRecord) {
  if (goalOf(next) === goalOf(work)) return;
  return yield* cannotRun(
    "This would give the work another goal, and only the person sets that.",
    "Keep the first blank and the name as they are.",
  );
});

const placeOfRun = Effect.fnUntraced(function* (runId: string) {
  const open = yield* openForChange(runId);
  const work = yield* (yield* Store).work(open.run.workId);
  const place: Place = {
    on: open.run.endedAt === null ? "run" : "afterEnd",
    now: open.run.plan.workflow,
    values: {},
    number: open.plan,
    begun: open.begun,
    work,
    // What `drawAnew` in `take-in.ts` makes of the work when the change stands in the log.
    workWith: (workflow) => {
      const event = { type: "planChanged", workflow, words: "", proposedBy: "person" } as const;
      return followRun(work, open.run, event, { at: work.updatedAt });
    },
  };
  const refuse = Effect.fnUntraced(function* (next: WorkRecord, workflow: Workflow) {
    yield* refuseOtherGoal(work, next);
    yield* refuseWorkers(open, workflow);
    const how = { workflow, words: "", proposedBy: "person", basedOn: open.plan } as const;
    // The same rule that holds at the press, without a second copy of it.
    yield* planEventFor({ ...how, input: open.input }, open.events).pipe(Effect.catch(fromRunner));
  });
  return { ...place, refuse };
});

/** The id of the newest run of a work. `runs` are all of that work. */
export const lastIdOf = (runs: readonly RunRecord[]) => runs.at(-1)?.runId ?? null;

const placeOfWork = Effect.fnUntraced(function* ({ workId, lastRunId }: Target) {
  const store = yield* Store;
  const work = yield* store.work(workId);
  const { workflow: now, values, version } = work;
  if (work.archived) return yield* notNow("This work is in the archive.", "Unarchive it first.");
  if (work.drawingState === "drawing") return yield* isBeingDrawn();
  if (now === null) return yield* notNow("There is no drawing yet.", "Ask for one first.");
  const runs = yield* store.runsOf(workId);
  if (lastIdOf(runs) !== lastRunId) {
    return yield* notNow("A run of this work has begun since.", askAgain);
  }
  if (!noneGoesOn(runs)) return yield* notNow("A run of this work can still go on.", askAgain);
  const place: Place = {
    on: runs.length === 0 ? "draft" : "nextRun",
    now,
    values,
    number: version,
    begun: [],
    work,
    workWith: (workflow, done) => ({
      ...work,
      workflow,
      values: answersAfter(work, workflow, done),
    }),
  };
  const refuse = Effect.fnUntraced(function* (
    next: WorkRecord,
    workflow: Workflow,
    wasThere: readonly Workflow[],
  ) {
    const [problem] = newProblems([now, ...wasThere], workflow, "person");
    if (problem !== undefined) return yield* cannotRun(problem.text, askAgain);
    yield* refuseOtherGoal(work, next);
    yield* checkModels({ workflow: { ...workflow, steps: otherSteps(now, workflow) }, reused: [] });
  });
  return { ...place, refuse };
});

/**
 * The drawing that a proposal changes, or why nothing can be changed there now. `refuse` says why it
 * cannot become another one. `wasThere` are drawings that the person had, with all that is wrong in them.
 */
export const placeOf = (target: Target) =>
  target.runId === null ? placeOfWork(target) : placeOfRun(target.runId);
