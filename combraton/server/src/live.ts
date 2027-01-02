import type {
  CallError,
  WorkListUpdate,
  WorkRow,
  WorkUpdate,
  WorkView,
} from "@combraton/drawing/views";
import type { DrawingRuns } from "@combraton/runner";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Semaphore from "effect/Semaphore";
import type * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import type { AppClock } from "./app-clock.ts";
import { goalOfChat, lastRead, typedFor } from "./chat-goal.ts";
import { Chats } from "./chats.ts";
import { makeDoing } from "./doing.ts";
import { notFound } from "./errors.ts";
import { makeFileNews } from "./file-news.ts";
import { scheduleWithoutKeys } from "./keys-in-view.ts";
import { modelHints } from "./models.ts";
import { unmarkWholeFolders } from "./old-folders.ts";
import { openProposalOf } from "./proposal-list.ts";
import type { ReadyAgents } from "./ready-agents.ts";
import type { RunRecord, WorkRecord } from "./records.ts";
import { chatsIn, eventsOf } from "./run-past.ts";
import { scheduleViewOf } from "./schedule-view.ts";
import { Store } from "./store.ts";
import { type Rows, rowUpdates, workUpdates } from "./updates.ts";
import { workRow, workView } from "./work-view.ts";

/** What every page is shown, kept in memory so that pages do not read the database. */
export class Live extends Context.Service<
  Live,
  {
    /** Reads a piece of work again and tells the pages. Call it after every change of the store. */
    readonly refresh: (workId: string) => Effect.Effect<void, CallError>;
    /**
     * Does the merge of a run and reads its work again. Until then the pages are not told that the
     * merge began, as that means a merge whose end nobody saw.
     */
    readonly whileMerging: (
      run: Pick<RunRecord, "runId" | "workId">,
    ) => <A, E, R>(merge: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
    readonly work: (workId: string) => Effect.Effect<WorkView, CallError>;
    /** All work of a project that is not in the archive, the newest first. */
    readonly worksOf: (projectId: string) => readonly WorkView[];
    /** When the pages were told last that files of this run may have changed, or `null`. */
    readonly filesNewsOf: (runId: string) => number | null;
    readonly watchWork: (input: {
      readonly workId: string;
    }) => Stream.Stream<WorkUpdate, CallError>;
    readonly watchAllWork: () => Stream.Stream<WorkListUpdate, CallError>;
  }
>()("@combraton/server/live") {}

/** Everything as it is at one moment. It is replaced as a whole and never changed. */
interface Shown {
  readonly works: ReadonlyMap<string, WorkView>;
  readonly rows: Rows;
}

const worksIn = ({ rows, works }: Shown, projectId: string): readonly WorkView[] =>
  [...rows.values()]
    .filter((row) => row.projectId === projectId && !row.archived)
    .flatMap(({ workId }) => works.get(workId) ?? []);

const findWork = Effect.fnUntraced(function* (read: () => Shown, workId: string) {
  return read().works.get(workId) ?? (yield* notFound("work"));
});

/** The chats of a work, and those that cannot go on because the folder they worked in is removed. */
const chatsOf = Effect.fnUntraced(function* (workId: string, runs: readonly RunRecord[]) {
  const removed = runs.filter(({ folderRemoved }) => folderRemoved !== null);
  // Also of runs that no page shows any more: an old link still leads to their chats.
  const closed = yield* Effect.forEach(removed, (run) =>
    eventsOf(run).pipe(
      Effect.map(chatsIn),
      Effect.catch((error) =>
        Effect.logWarning("The chats of an old run could not be read", { error }).pipe(
          Effect.as([]),
        ),
      ),
    ),
  );
  return { kept: yield* (yield* Store).chatsOf(workId), closed: closed.flat() };
});

const viewOf = Effect.fnUntraced(function* (
  work: WorkRecord,
  runs: readonly RunRecord[],
  goal: string | null,
) {
  const view = workView({ ...work, goal: goal ?? "" }, runs, yield* modelHints(work));
  const proposal = yield* openProposalOf(work.workId, runs);
  // Work must stay in sight also when its schedule cannot be read.
  const schedule = yield* scheduleViewOf(work.workId, runs).pipe(Effect.orElseSucceed(() => null));
  return {
    ...view,
    ...(proposal && { proposal }),
    ...(schedule && { schedule: scheduleWithoutKeys(schedule) }),
  } satisfies WorkView;
});

/** The goal to show: of the run that goes on, or else what the next run would get. */
const goalToShow = Effect.fnUntraced(function* (
  work: WorkRecord,
  runs: readonly RunRecord[],
  before: WorkView | undefined,
) {
  const open = runs.find(({ endedAt }) => endedAt === null);
  const fixed = typedFor(work) ?? open?.plan.goal ?? null;
  if (fixed !== null || work.startedFromChat === null) return fixed;
  return (yield* goalOfChat(work.startedFromChat)) ?? (before ? lastRead(before) : null);
});

/** One piece of work as it is now. `before` is what was shown of it last. */
const readOne = Effect.fnUntraced(function* (
  workId: string,
  how: { readonly before: WorkView | undefined; readonly seen: (run: RunRecord) => RunRecord },
) {
  const store = yield* Store;
  const work = yield* store.work(workId);
  const runs = (yield* store.runsOf(workId)).map(how.seen);
  const view = yield* viewOf(work, runs, yield* goalToShow(work, runs, how.before));
  return { view, row: workRow(work, view, yield* chatsOf(workId, runs)) };
});

const readAll = Effect.gen(function* () {
  const store = yield* Store;
  const all = yield* store.runs;
  const works = new Map<string, WorkView>();
  const rows: [string, WorkRow][] = [];
  for (const work of yield* store.works) {
    const runs = all.filter(({ workId }) => workId === work.workId);
    // A chat is read when its drawing is opened.
    const view = yield* viewOf(work, runs, typedFor(work) ?? runs.at(-1)?.plan.goal ?? null);
    works.set(work.workId, view);
    rows.push([work.workId, workRow(work, view, yield* chatsOf(work.workId, runs))]);
  }
  const shown: Shown = { works, rows: new Map(rows) };
  return shown;
});

/** The same with one work read again. A new one stands first in the sidebar. */
function withOne(
  { works, rows }: Shown,
  { view, row }: Effect.Success<ReturnType<typeof readOne>>,
) {
  const { workId } = view;
  const isNew = !rows.has(workId);
  return {
    works: new Map(works).set(workId, view),
    rows: new Map(isNew ? [[workId, row], ...rows] : [...rows, [workId, row]]),
  };
}

// What agents do now is laid over what a page is sent. The rows and what is kept are made without it.
const listenTo = Effect.fnUntraced(function* ({ works }: Shown, news: PubSub.PubSub<void>) {
  const { doing } = yield* Chats;
  const tell = PubSub.publish(news, undefined);
  const files = yield* makeFileNews(tell);
  const agents = yield* makeDoing({ doing, tell, acts: files.agentActs });
  const now = {
    follow: (work: WorkView) => Effect.andThen(agents.follow(work), files.follow(work)),
    over: (work: WorkView) => files.over(agents.over(work)),
    filesNewsOf: files.lastOf,
  };
  yield* Effect.forEach(works.values(), now.follow, { discard: true });
  return now;
});

/**
 * What one page is sent. `news` says only that something is new. Each page is compared with what it
 * was sent last, so a slow one gets all it missed at once, and nobody ever waits for a page.
 */
const follow = <State, Update>(
  news: PubSub.PubSub<void>,
  read: () => State,
  updates: (sent: State | null, now: State) => readonly Update[],
): Stream.Stream<Update> =>
  Stream.unwrap(
    Effect.map(PubSub.subscribe(news), (subscription) =>
      Stream.concat(Stream.make(undefined), Stream.fromSubscription(subscription)).pipe(
        Stream.mapAccum(
          (): State | null => null,
          (sent) => {
            const now = read();
            return [now, updates(sent, now)] as const;
          },
        ),
      ),
    ),
  );

/** The merges that go on now. Only in memory: after a crash the page must hear of them. */
const makeMerges = () => {
  const now = new Set<string>();
  return {
    hide: (run: RunRecord): RunRecord =>
      now.has(run.runId) ? { ...run, seen: { ...run.seen, merging: false } } : run,
    during: <A, E, R>(runId: string, merge: Effect.Effect<A, E, R>) =>
      Effect.sync(() => now.add(runId)).pipe(
        Effect.andThen(merge),
        Effect.ensuring(Effect.sync(() => now.delete(runId))),
      ),
  };
};

// While no run of a drawing of a chat goes on, the person may have written more in the chat.
const canHaveNewGoal = ({ origin, runs }: WorkView) =>
  origin.kind === "chat" && runs.every(({ endedAt }) => endedAt !== null);

type Needs = AppClock | Chats | DrawingRuns | ReadyAgents | SqlClient.SqlClient | Store;

const make = Effect.gen(function* () {
  const here = Effect.provideContext(yield* Effect.context<Needs>());
  const one = yield* Semaphore.make(1);
  // Before anybody looks, so that a folder that is still whole can be used.
  yield* unmarkWholeFolders().pipe(Effect.ignore({ log: true }));
  let shown = yield* readAll;
  const news = yield* PubSub.sliding<void>(1);
  const now = yield* listenTo(shown, news);
  const merges = makeMerges();

  const work = (workId: string) => findWork(() => shown, workId);
  // One at a time: otherwise an older reading could take the place of a newer one.
  const refresh = Effect.fn("Live.refresh")(
    function* (workId: string) {
      const before = shown.works.get(workId);
      const read = yield* readOne(workId, { before, seen: merges.hide });
      shown = withOne(shown, read);
      yield* now.follow(read.view);
      yield* PubSub.publish(news, undefined);
    },
    one.withPermit,
    here,
  );

  const tryRefresh = flow(refresh, Effect.ignore({ log: true }));

  return Live.of({
    work,
    worksOf: (projectId) => worksIn(shown, projectId),
    filesNewsOf: now.filesNewsOf,
    refresh,
    whileMerging:
      ({ runId, workId }) =>
      (merge) =>
        merges.during(runId, merge).pipe(Effect.ensuring(tryRefresh(workId))),
    watchAllWork: () => follow(news, () => shown.rows, rowUpdates),
    watchWork: ({ workId }) =>
      Stream.unwrap(
        work(workId).pipe(
          Effect.tap((view) => (canHaveNewGoal(view) ? tryRefresh(workId) : Effect.void)),
          Effect.map((first) =>
            follow(news, () => now.over(shown.works.get(workId) ?? first), workUpdates),
          ),
        ),
      ),
  });
});

/** What pages see, read from the store once and kept up to date from then on. */
export const layerLive = Layer.effect(Live, make);
