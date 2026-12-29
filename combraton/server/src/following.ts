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
import type * as Scope from "effect/Scope";
import type * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import type { Chats } from "./chats.ts";
import { launchAll, launchFound, readEnds, remakeCards } from "./at-start.ts";
import { readAnew, setGoingOn, shownOf, untilRead } from "./going-on.ts";
import type { Live } from "./live.ts";
import { folderMoved, folderToRunIn, savedSetup } from "./project-setup.ts";
import { Projects } from "./projects.ts";
import { keepReceipt } from "./receipt.ts";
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
    /** Ends a run that the runner does not have any more, or whose log cannot be read (`isUnread`). */
    readonly end: (runId: string, isUnread?: boolean) => Effect.Effect<void, CallError>;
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
     * is made while the log of a changed run is not read: after a short time it is refused. With a
     * `runId`, the decision needs only that run.
     */
    readonly oneByOne: (
      workId: string,
      runId?: string,
    ) => <A, E, R>(work: Effect.Effect<A, E, R>) => Effect.Effect<A, E | CallError, R>;
    /** The same row for "Continue" and "End the run", the ways out when that log cannot be read. */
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
  const { projectId, projectFolder: agreed, dueAt } = plan;
  // Nobody is there who sees where a run of a schedule works, so it is where they said yes to.
  const now = dueAt === undefined ? null : yield* (yield* Projects).folderOf(projectId);
  if (now !== null && now !== agreed) {
    return yield* Effect.fail({ message: `${folderMoved} If that is right, try again.` });
  }
  // Asked here too, because the folder can be another place by now than at the press on Run.
  const found = yield* folderToRunIn(projectId, "try again").pipe(
    Effect.mapError(({ message, nextAction }) => ({ message: `${message} ${nextAction}` })),
  );
  // Never read anew for a run that has it: a program could have saved another command since.
  const setup = plan.setup ?? (yield* savedSetup(projectId));
  const { folder } = yield* (yield* RunFolders).create({
    runId,
    projectFolder: dueAt === undefined ? found : agreed,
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

/** A run that the server ends itself. Of one whose log is not read, the pages have seen nothing. */
const endedByServer = (run: RunRecord, endedAt: string, isUnread: boolean): RunRecord => {
  const { goingOn: _goingOn, ...seen } = run.seen;
  // One from an earlier end says less. What a merge took stands for good.
  const receipt = run.mergedAt === null ? null : run.receipt;
  const ended = { ...run, seen, trouble: null, endedAt, receipt };
  return isUnread ? { ...ended, eventsSeen: 0, seen: { ...seen, endedUnread: true } } : ended;
};

/** `Following.end`, with what follows the runs now. The receipt is made in `background`. */
const endWith = (fibers: FiberMap.FiberMap<string>, known: Known, background: Scope.Scope) =>
  Effect.fn("Following.end")(function* (runId: string, isUnread = false) {
    yield* FiberMap.remove(fibers, runId);
    const endedAt = DateTime.formatIso(yield* DateTime.now);
    yield* remake(known, runId, (run) => endedByServer(run, endedAt, isUnread));
    known.delete(runId);
    // Its folder may not answer. Who needs the receipt before makes it.
    yield* Effect.forkIn(makeReceipt(runId), background);
  });

const make = Effect.gen(function* () {
  const here = Effect.provideContext(yield* Effect.context<Needs>());
  const store = yield* Store;
  const known: Known = new Map();
  const fibers = yield* FiberMap.make<string>();

  const launch = Effect.fn("Following.launch")(function* (runId: string, onlyIfMissing = false) {
    if ((yield* store.run(runId)).trouble !== null) {
      // What the pages have seen is made from events, and after a start of the app none are here.
      const eventsSeen = known.get(runId)?.length ?? 0;
      yield* remake(known, runId, (run) => ({ ...run, trouble: null, eventsSeen }));
    }
    // It is in the map before it begins, or two launches at the same moment would both begin.
    const how = { onlyIfMissing, startImmediately: false };
    yield* FiberMap.run(fibers, runId, here(carry(known, runId)), how);
  }, here);
  const carryOn = Effect.fn("Following.carryOn")(function* (runId: string) {
    const { trouble } = yield* store.run(runId);
    if (trouble === null && !(yield* FiberMap.has(fibers, runId))) yield* launch(runId, true);
  });
  const change = flow(changeWith(fibers, launch), here);
  const end = flow(endWith(fibers, known, yield* Effect.scope), here);

  const all = yield* store.runs;
  // In the background, so that a run whose events cannot be read never holds up the start.
  yield* remakeCards(all).pipe(here, Effect.forkScoped);
  yield* readEnds(all).pipe(here, Effect.forkScoped);
  const inTurn = oneByOne();
  yield* launchAll(all, (run) => {
    const { runId, workId, trouble } = run;
    const one = launchFound(run, FiberMap.has(fibers, runId), launch(runId, true));
    // One in trouble is changed before it is launched, so no click may come in between.
    return trouble === null ? one : inTurn(workId)(one);
  }).pipe(here, Effect.forkScoped);
  return Following.of({
    launch,
    change,
    carryOn,
    end,
    evenUnread: inTurn,
    oneByOne: (workId, runId) => (work) =>
      inTurn(workId)(Effect.andThen(untilRead(workId, runId).pipe(here), work)),
  });
});

/** Goes on with every run that was open when the app stopped. */
export const layerFollowing = Layer.effect(Following, make);
