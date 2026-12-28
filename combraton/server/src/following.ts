// Brings runs to the runner and follows what happens in them, also after the app was started again.
import { type CallError, Trouble } from "@combraton/drawing/views";
import type { ProjectMemory } from "@combraton/memory";
import { DrawingRuns, type OneByOne, oneByOne, RunFolders, RunLog } from "@combraton/runner";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import type { Chats } from "./chats.ts";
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
     * Gives the order that changes the drawing of a run, then reads the log up to its newest event
     * and follows the run anew. It may have come to its end meanwhile, and gone on after it. When the
     * app stops in between, the next start finds that out.
     */
    readonly change: (
      runId: string,
      order: Effect.Effect<void, CallError>,
    ) => Effect.Effect<void, CallError>;
    /** Launches an open run that nobody carries. A paused one waits for the person's "Continue". */
    readonly carryOn: (runId: string) => Effect.Effect<void, CallError>;
    /** One decision about a piece of work after the other, so that two clicks do not both count. */
    readonly oneByOne: OneByOne;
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
  yield* remake(known, runId, (run) => {
    const otherwise = run.folder === null ? "prepareFailed" : "restarted";
    return { ...run, trouble: { why: isTrouble(why) ? why : otherwise, text: message, output } };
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

const setGoingOn = Effect.fnUntraced(function* (runId: string, isGoingOn: boolean) {
  yield* (yield* Store).changeRun(runId, ({ seen: { goingOn: _before, ...seen }, ...run }) => ({
    ...run,
    seen: isGoingOn ? { ...seen, goingOn: true } : seen,
  }));
});

/** How many events of a run the pages have seen the result of. */
const shownOf = ({ view, eventsSeen }: RunRecord) => (view === null ? 0 : eventsSeen);

/**
 * Takes in what the log has of a run whose drawing was to change. Only this tells whether the runner
 * took the order, and whether the run went on after its end. Then it is open again.
 */
const seeIfItWentOn = Effect.fnUntraced(function* (known: Known, run: RunRecord) {
  const events = yield* (yield* RunLog).read(run.runId);
  yield* Effect.forEach(events, takeIn(known, run.runId, shownOf(run)), { discard: true });
  yield* setGoingOn(run.runId, false);
});

/**
 * The same after a start of the app, before the first call: else one could merge a run that goes on.
 * If it fails, the launch of the run tries it again.
 */
const seeWhichWentOn = (known: Known, runs: readonly RunRecord[]) =>
  Effect.forEach(
    runs.filter(({ seen }) => seen.goingOn),
    (run) => seeIfItWentOn(known, run).pipe(Effect.ignore({ log: true })),
    { discard: true },
  );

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

/** The whole way of a run, from wherever it is. */
const carry = Effect.fn("Following.carry")(
  function* (known: Known, runId: string) {
    const store = yield* Store;
    const before = yield* store.run(runId);
    if (before.seen.goingOn) yield* seeIfItWentOn(known, before);
    const run = yield* store.run(runId);
    if (run.endedAt === null) {
      const folder = run.folder ?? (yield* prepare(run));
      yield* (yield* DrawingRuns).start(inputOf(run, folder));
    }
    // Only now the page says that the folder is ready and the run goes on.
    if (run.eventsSeen === 0 || run.view === null) yield* remake(known, runId, (one) => one);
    yield* follow(known, run);
  },
  (work, known, runId) =>
    work.pipe(
      Effect.catch((refusal) => giveUp(known, runId, refusal)),
      Effect.catchDefect((cause) =>
        giveUp(known, runId, { message: "Combraton lost sight of this run.", cause }),
      ),
      Effect.catch((error) => Effect.logError("A run is not followed any more", { runId, error })),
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
  const change = Effect.fn("Following.change")(
    function* (runId: string, order: Effect.Effect<void, CallError>) {
      yield* setGoingOn(runId, true);
      const answer = yield* Effect.exit(order);
      // Whoever follows it stops at an end, and may have read one right before the order.
      yield* FiberMap.remove(fibers, runId);
      known.delete(runId);
      // Before the next click counts, so that nobody merges a run that goes on. If it fails, the
      // launch tries it again.
      yield* seeIfItWentOn(known, yield* store.run(runId)).pipe(Effect.ignore({ log: true }));
      yield* launch(runId);
      yield* answer;
    },
    here,
    Effect.uninterruptible,
  );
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
  yield* seeWhichWentOn(known, all).pipe(here);
  yield* Effect.forEach(all.filter(isToLaunch), ({ runId }) => launch(runId), { discard: true });
  return Following.of({ launch, change, carryOn, end, oneByOne: oneByOne() });
});

/** Goes on with every run that was open when the app stopped. */
export const layerFollowing = Layer.effect(Following, make);
