import type {
  CallError,
  WorkListUpdate,
  WorkRow,
  WorkUpdate,
  WorkView,
} from "@combraton/drawing/views";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import { notFound } from "./errors.ts";
import { Store } from "./store.ts";
import { type Rows, rowUpdates, workUpdates } from "./updates.ts";
import { workRow, workView } from "./work-view.ts";

/** What every page is shown, kept in memory so that pages do not read the database. */
export class Live extends Context.Service<
  Live,
  {
    /** Reads a piece of work again and tells the pages. Call it after every change of the store. */
    readonly refresh: (workId: string) => Effect.Effect<void, CallError>;
    readonly work: (workId: string) => Effect.Effect<WorkView, CallError>;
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

const readAll = Effect.gen(function* () {
  const store = yield* Store;
  const all = yield* store.runs;
  const works = new Map<string, WorkView>();
  const rows: [string, WorkRow][] = [];
  for (const work of yield* store.works) {
    const view = workView(
      work,
      all.filter(({ workId }) => workId === work.workId),
    );
    works.set(work.workId, view);
    rows.push([work.workId, workRow(work, view, yield* store.chatsOf(work.workId))]);
  }
  const shown: Shown = { works, rows: new Map(rows) };
  return shown;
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

const make = Effect.gen(function* () {
  const store = yield* Store;
  const one = yield* Semaphore.make(1);
  let shown = yield* readAll;
  const news = yield* PubSub.sliding<void>(1);

  const work = Effect.fnUntraced(function* (workId: string) {
    return shown.works.get(workId) ?? (yield* notFound("work"));
  });
  // One at a time: otherwise an older reading could take the place of a newer one.
  const refresh = Effect.fn("Live.refresh")(function* (workId: string) {
    const record = yield* store.work(workId);
    const view = workView(record, yield* store.runsOf(workId));
    const row = [workId, workRow(record, view, yield* store.chatsOf(workId))] as const;
    const isNew = !shown.rows.has(workId);
    shown = {
      works: new Map(shown.works).set(workId, view),
      rows: new Map(isNew ? [row, ...shown.rows] : [...shown.rows, row]),
    };
    yield* PubSub.publish(news, undefined);
  }, one.withPermit);

  return Live.of({
    work,
    refresh,
    watchAllWork: () => follow(news, () => shown.rows, rowUpdates),
    watchWork: ({ workId }) =>
      Stream.unwrap(
        Effect.map(work(workId), (first) =>
          follow(news, () => shown.works.get(workId) ?? first, workUpdates),
        ),
      ),
  });
});

/** What pages see, read from the store once and kept up to date from then on. */
export const layerLive = Layer.effect(Live, make);
