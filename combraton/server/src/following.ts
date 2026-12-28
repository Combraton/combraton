// Brings runs to the runner and follows what happens in them, also after the app was started again.
import { type CallError, Trouble } from "@combraton/drawing/views";
import type { ProjectMemory } from "@combraton/memory";
import {
  DrawingRuns,
  type NumberedRunEvent,
  type OneByOne,
  oneByOne,
  RunFolders,
  type RunLog,
} from "@combraton/runner";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import { Chats } from "./chats.ts";
import { countWhileAsking } from "./files-while-asking.ts";
import { Live } from "./live.ts";
import { folderToRunIn, savedSetup } from "./project-setup.ts";
import type { Projects } from "./projects.ts";
import { keepReceipt, remakeCard } from "./receipt.ts";
import type { RunRecord } from "./records.ts";
import { chatsIn } from "./run-past.ts";
import { keepNotes } from "./step-notes.ts";
import { Store } from "./store.ts";
import { runView } from "./view.ts";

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
    /** Launches an open run that nobody carries. A paused one waits for the person's "Continue". */
    readonly carryOn: (runId: string) => Effect.Effect<void, CallError>;
    /** One decision about a piece of work after the other, so that two clicks do not both count. */
    readonly oneByOne: OneByOne;
  }
>()("@combraton/server/following") {}

/** The events of the open runs that were read since the app started. */
type Known = Map<string, readonly NumberedRunEvent[]>;

const isTrouble = Schema.is(Trouble);

/** Changes a run, makes its view again and tells the pages. */
const remake = Effect.fnUntraced(function* (
  known: Known,
  runId: string,
  change: (run: RunRecord) => RunRecord,
) {
  const store = yield* Store;
  const live = yield* Live;
  yield* store.changeRun(runId, (run) => {
    const changed = change(run);
    return { ...changed, view: runView(changed, known.get(runId) ?? []) };
  });
  const { workId } = yield* store.run(runId);
  yield* store.keepChats(workId, chatsIn(known.get(runId) ?? []));
  yield* live.refresh(workId);
});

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
  // Asked here too, because the folder can be another place by now than at the press on Run.
  const projectFolder = yield* folderToRunIn(plan.projectId, "try again").pipe(
    Effect.mapError(({ message, nextAction }) => ({ message: `${message} ${nextAction}` })),
  );
  const setup = yield* savedSetup(plan.projectId);
  const { folder } = yield* (yield* RunFolders).create({
    runId,
    projectFolder,
    copyFiles: setup?.copyFiles ?? [],
    prepareCommand: setup?.prepareCommand ?? null,
    from: plan.taken?.files ?? null,
  });
  yield* (yield* Store).changeRun(runId, (run) => ({ ...run, folder }));
  return folder;
});

/** What the server has to look up itself when something happened, because the event cannot tell it. */
const whatIsSeen = Effect.fnUntraced(function* (run: RunRecord, { event }: NumberedRunEvent) {
  const { seen, plan } = run;
  if (event.type !== "stepEnded" || seen.chatAsText.includes(event.stepId)) return seen;
  const chatId = run.view?.steps.find(({ stepId }) => stepId === event.stepId)?.chatId;
  const isCopy = plan.continueChats.some(({ stepId }) => stepId === event.stepId);
  if (!isCopy || chatId == null || !(yield* (yield* Chats).cameAsText(chatId))) return seen;
  return { ...seen, chatAsText: [...seen.chatAsText, event.stepId] };
});

// The person sees the question at once, and the number of files as soon as they are counted.
const tellWhileAsking = Effect.fnUntraced(
  function* (known: Known, runId: string, events: readonly NumberedRunEvent[]) {
    const counted = yield* countWhileAsking(runId, events);
    if (counted === null) return;
    const { stepId, ...changed } = counted;
    const store = yield* Store;
    yield* store.changeRun(runId, (run) => {
      // The run can have ended since. Without its events nothing can be made of it any more.
      const now = known.get(runId);
      const before = run.seen.changedWhenAsked ?? {};
      // A count of an earlier question can take longer than that of a later one.
      if (now === undefined || (before[stepId]?.event ?? 0) > changed.event) return run;
      const changedWhenAsked = { ...before, [stepId]: changed };
      const next = { ...run, seen: { ...run.seen, changedWhenAsked } };
      return { ...next, view: runView(next, now) };
    });
    yield* (yield* Live).refresh((yield* store.run(runId)).workId);
  },
  Effect.catch((error) => Effect.logWarning("A step that asks was not shown anew", error)),
);

const isLast = ({ event }: NumberedRunEvent) => event.type === "finished" || event.type === "ended";

/**
 * Takes in one event. After a start of the app all of them come once more, and those that the pages
 * have seen already are only read, so nothing is saved or shown twice.
 */
const takeIn = (known: Known, runId: string, shown: number) =>
  Effect.fnUntraced(function* (event: NumberedRunEvent) {
    const before = known.get(runId) ?? [];
    if (event.number <= before.length) return;
    const events = [...before, event];
    known.set(runId, events);
    if (event.number <= shown) return;
    // Before the pages hear of it, because the details of a step name its notes.
    if (event.event.type === "stepEnded") yield* keepNotes(runId, events);
    const endedAt = isLast(event) ? event.at : null;
    const run = yield* (yield* Store).run(runId);
    const seen = yield* whatIsSeen(run, event).pipe(
      Effect.catchTags({
        RunnerError: ({ message, cause }) =>
          Effect.logWarning("Something about a run could not be seen", { message, cause }).pipe(
            Effect.as(run.seen),
          ),
      }),
    );
    yield* remake(known, runId, (run) => ({
      ...run,
      // What was merged is known for good. Of the rest, nobody has looked at the files since.
      seen: {
        ...run.seen,
        chatAsText: seen.chatAsText,
        now: run.mergedAt === null ? null : run.seen.now,
      },
      eventsSeen: event.number,
      endedAt: run.endedAt ?? endedAt,
    }));
    yield* Effect.forkChild(tellWhileAsking(known, runId, events));
    if (!isLast(event)) return;
    yield* keepReceipt(runId);
    known.delete(runId);
  });

const follow = Effect.fn("Following.follow")(function* (known: Known, run: RunRecord) {
  const runs = yield* DrawingRuns;
  const shown = run.view === null ? 0 : run.eventsSeen;
  yield* runs.events(run.runId).pipe(
    Stream.runForEach(takeIn(known, run.runId, shown)),
    Effect.retry({
      while: ({ _tag }) => _tag === "RunnerError",
      schedule: Schedule.exponential("1 second"),
      times: 4,
    }),
  );
});

/** The whole way of a run, from wherever it is. */
const carry = Effect.fn("Following.carry")(
  function* (known: Known, runId: string) {
    const run = yield* (yield* Store).run(runId);
    if (run.endedAt === null) {
      const folder = run.folder ?? (yield* prepare(run));
      const { taken: _taken, wroteBefore: _wrote, ...plan } = run.plan;
      yield* (yield* DrawingRuns).start({ ...plan, folder });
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
  const end = Effect.fn("Following.end")(function* (runId: string) {
    yield* FiberMap.remove(fibers, runId);
    const endedAt = DateTime.formatIso(yield* DateTime.now);
    yield* remake(known, runId, (run) => ({ ...run, trouble: null, endedAt }));
    yield* keepReceipt(runId);
    known.delete(runId);
  }, here);

  const all = yield* store.runs;
  // In the background, so that a run whose events cannot be read never holds up the start.
  yield* Effect.forEach(
    all.filter(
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
  ).pipe(here, Effect.forkScoped);
  for (const { runId, endedAt, view, trouble, folder } of all) {
    if (endedAt !== null && view !== null) continue;
    // Only the person can say that a folder is to be prepared once more.
    if (trouble !== null && folder === null) continue;
    yield* launch(runId);
  }
  return Following.of({ launch, carryOn, end, oneByOne: oneByOne() });
});

/** Goes on with every run that was open when the app stopped. */
export const layerFollowing = Layer.effect(Following, make);
