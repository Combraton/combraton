// Brings runs to the runner and follows what happens in them, also after the app was started again.
import { type CallError, Trouble } from "@combraton/drawing/views";
import type { ProjectMemory } from "@combraton/memory";
import { DrawingRuns, type OneByOne, oneByOne, RunFolders, type RunLog } from "@combraton/runner";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import type { Chats } from "./chats.ts";
import { readAnew, setGoingOn, shownOf, untilRead } from "./going-on.ts";
import type { Live } from "./live.ts";
import { projectFolderOf, savedSetup } from "./project-setup.ts";
import type { Projects } from "./projects.ts";
import { keepReceipt, remakeCard } from "./receipt.ts";
import { inputOf, type RunRecord } from "./records.ts";
import { Store } from "./store.ts";
import { type Known, remake, takeIn } from "./take-in.ts";

type Needs =
  | Store
  | Live
  | Chats
  | DrawingRuns
  | RunFolders
  | RunLog
  | Projects
  | ProjectMemory
  | SqlClient.SqlClient;

/** Keeps every open run going in the background, and the pages up to date about it. */
export class Following extends Context.Service<
  Following,
  {
    /** Gets the folder ready if it is not, starts the run or goes on with it, and follows it. */
    readonly launch: (runId: string) => Effect.Effect<void, CallError>;
    /** Ends a run that the runner does not have, or not any more. */
    readonly end: (runId: string) => Effect.Effect<void, CallError>;
    /**
     * Gives the order that changes the drawing of a run, and follows the run anew from the start of
     * its log. It may have come to its end meanwhile, and gone on after it. A mark says until then
     * that nobody knows, also when the app stops in between.
     */
    readonly change: (
      runId: string,
      order: Effect.Effect<void, CallError>,
    ) => Effect.Effect<void, CallError>;
    /** Launches an open run that nobody carries. A paused one waits for the person's "Continue". */
    readonly carryOn: (runId: string) => Effect.Effect<void, CallError>;
    /**
     * One decision about a piece of work after the other, so that two clicks do not both count. None
     * is made while the log of a changed run is not read: after a short time it is refused.
     */
    readonly oneByOne: (
      workId: string,
    ) => <A, E, R>(work: Effect.Effect<A, E, R>) => Effect.Effect<A, E | CallError, R>;
    /** The same row for "Continue", which is the way out when that log could not be read. */
    readonly evenUnread: OneByOne;
  }
>()("@combraton/server/following") {}

const isTrouble = Schema.is(Trouble);

/** Why a run cannot go on, from the runner or from our own calls. */
interface Refusal {
  readonly why?: string;
  readonly message: string;
  readonly output?: string | null;
  readonly cause?: unknown;
}

const giveUp = Effect.fnUntraced(function* (known: Known, runId: string, refusal: Refusal) {
  const { why, message, output = null, cause } = refusal;
  yield* Effect.logWarning("A run cannot go on", { runId, why, message, cause });
  // Its log is not read, so nobody knows whether the end that was saved still holds. It is open then,
  // so that the person can let it go on. That reads the log from the start.
  const isUnread = (yield* (yield* Store).run(runId)).seen.goingOn === true;
  if (isUnread) known.delete(runId);
  yield* remake(known, runId, (run) => {
    const otherwise = run.folder === null ? "prepareFailed" : "restarted";
    const trouble = { why: isTrouble(why) ? why : otherwise, text: message, output };
    return { ...run, trouble, endedAt: isUnread ? null : run.endedAt };
  });
});

/** Makes the run's own folder. The command that prepares it runs here, and only here. */
const prepare = Effect.fn("Following.prepare")(function* ({ runId, plan }: RunRecord) {
  const setup = yield* savedSetup(plan.projectId);
  const { folder } = yield* (yield* RunFolders).create({
    runId,
    projectFolder: yield* projectFolderOf(plan.projectId),
    copyFiles: setup?.copyFiles ?? [],
    prepareCommand: setup?.prepareCommand ?? null,
    from: plan.taken?.files ?? null,
  });
  yield* (yield* Store).changeRun(runId, (run) => ({ ...run, folder }));
  return folder;
});

const follow = Effect.fn("Following.follow")(function* (known: Known, run: RunRecord) {
  const runs = yield* DrawingRuns;
  yield* runs.events(run.runId).pipe(
    Stream.runForEach(takeIn(known, run.runId, shownOf(run))),
    Effect.retry({
      while: ({ _tag }) => _tag === "RunnerError",
      schedule: Schedule.exponential("1 second"),
      times: 4,
    }),
  );
  // Not at its last event: the person can go on in the same moment, and the next one builds on it.
  known.delete(run.runId);
});

/** Makes the receipt of a run that is over. When it breaks off, it is made when somebody asks for it. */
const makeReceipt = Effect.fnUntraced(
  function* (runId: string) {
    const { endedAt, receipt, mergedAt } = yield* (yield* Store).run(runId);
    if (endedAt !== null && receipt === null && mergedAt === null) yield* keepReceipt(runId);
  },
  (work, runId) =>
    Effect.catchCause(work, (cause) =>
      Effect.logWarning("The receipt of a run could not be made", { runId }, cause),
    ),
);

/** The whole way of a run, from wherever it is. */
const carry = Effect.fn("Following.carry")(
  function* (known: Known, runId: string) {
    const store = yield* Store;
    if ((yield* store.run(runId)).seen.goingOn) yield* readAnew(known, runId);
    const run = yield* store.run(runId);
    if (run.endedAt === null) {
      const folder = run.folder ?? (yield* prepare(run));
      yield* (yield* DrawingRuns).start(inputOf(run, folder));
    }
    // Only now the page says that the folder is ready and the run goes on.
    if (run.eventsSeen === 0 || run.view === null) yield* remake(known, runId, (one) => one);
    yield* follow(known, run);
    // Not on the way there: it reads the folder, and that must not hold up what the run is now.
    yield* makeReceipt(runId);
  },
  (work, known, runId) =>
    work.pipe(
      Effect.catch((refusal) => giveUp(known, runId, refusal)),
      Effect.catchDefect((cause) =>
        giveUp(known, runId, { message: "Combraton lost sight of this run.", cause }),
      ),
      Effect.catchCause((cause) =>
        Effect.logError("A run is not followed any more", { runId }, cause),
      ),
    ),
);

/** Makes the cards of runs that rest by the rules of this version. */
const remakeCards = (runs: readonly RunRecord[]) =>
  Effect.forEach(
    runs.filter(
      ({ view, receipt, mergedAt }) => view !== null && receipt === null && mergedAt === null,
    ),
    (run) =>
      remakeCard(run).pipe(
        // One old run that breaks must not keep the others from it.
        Effect.catchCause((cause) =>
          Effect.logWarning("A card could not be made anew", { runId: run.runId }, cause),
        ),
      ),
    { concurrency: "unbounded", discard: true },
  );

/** Whether a start of the app goes on with a run. */
const isToLaunch = ({ endedAt, view, trouble, folder, seen }: RunRecord): boolean => {
  // Only the person can say that a folder is to be prepared once more.
  if (trouble !== null && folder === null) return false;
  return endedAt === null || view === null || seen.goingOn === true;
};

/** Goes on with the runs that were open when the app stopped. One that breaks keeps no other from it. */
const launchAll = (
  runs: readonly RunRecord[],
  launch: (runId: string) => Effect.Effect<void, CallError>,
) =>
  Effect.forEach(
    runs.filter(isToLaunch),
    ({ runId }) =>
      launch(runId).pipe(
        Effect.catchCause((cause) =>
          Effect.logError("A run could not be launched", { runId }, cause),
        ),
      ),
    { discard: true },
  );

/** `Following.change`, with what follows the runs now and what follows one anew. */
const changeWith = (
  fibers: FiberMap.FiberMap<string>,
  launch: (runId: string) => Effect.Effect<void, CallError>,
) =>
  Effect.fn("Following.change")(function* (runId: string, order: Effect.Effect<void, CallError>) {
    yield* setGoingOn(runId, true);
    const answer = yield* Effect.exit(order);
    // Whoever follows it stops at an end, and may have read one right before the order. The next one
    // begins with the whole log.
    yield* FiberMap.remove(fibers, runId);
    yield* launch(runId);
    // So that the page shows it at once. When it takes longer, the mark keeps other decisions back.
    yield* untilRead((yield* (yield* Store).run(runId)).workId).pipe(Effect.ignore);
    yield* answer;
  }, Effect.uninterruptible);

const make = Effect.gen(function* () {
  const here = Effect.provideContext(yield* Effect.context<Needs>());
  const store = yield* Store;
  const known: Known = new Map();
  const fibers = yield* FiberMap.make<string>();

  const launch = Effect.fn("Following.launch")(function* (runId: string) {
    if ((yield* store.run(runId)).trouble !== null) {
      // What the pages have seen is made from events, and after a start of the app none are here.
      const eventsSeen = known.get(runId)?.length ?? 0;
      yield* remake(known, runId, (run) => ({ ...run, trouble: null, eventsSeen }));
    }
    yield* FiberMap.run(fibers, runId, here(carry(known, runId)));
  }, here);
  const carryOn = Effect.fn("Following.carryOn")(function* (runId: string) {
    const { trouble } = yield* store.run(runId);
    if (trouble === null && !(yield* FiberMap.has(fibers, runId))) yield* launch(runId);
  });
  const change = flow(changeWith(fibers, launch), here);
  const end = Effect.fn("Following.end")(function* (runId: string) {
    yield* FiberMap.remove(fibers, runId);
    const endedAt = DateTime.formatIso(yield* DateTime.now);
    yield* remake(known, runId, (run) => ({ ...run, trouble: null, endedAt }));
    yield* keepReceipt(runId);
    known.delete(runId);
  }, here);

  const all = yield* store.runs;
  // In the background, so that a run whose events cannot be read never holds up the start.
  yield* remakeCards(all).pipe(here, Effect.forkScoped);
  yield* launchAll(all, launch).pipe(Effect.forkScoped);
  const inTurn = oneByOne();
  return Following.of({
    launch,
    change,
    carryOn,
    end,
    evenUnread: inTurn,
    oneByOne: (workId) => (work) =>
      inTurn(workId)(Effect.andThen(untilRead(workId).pipe(here), work)),
  });
});

/** Goes on with every run that was open when the app stopped. */
export const layerFollowing = Layer.effect(Following, make);
