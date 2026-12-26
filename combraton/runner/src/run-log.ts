import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import { RunnerError } from "./errors.ts";
import { NumberedRunEvent, RunEvent } from "./run-events.ts";

/** The saved events of all runs. They are the only record of a run: everything else is read from them. */
export class RunLog extends Context.Service<
  RunLog,
  {
    readonly read: (runId: string) => Effect.Effect<readonly NumberedRunEvent[], RunnerError>;
    /** Saves events together, or none of them. `false` means that the run is over already. */
    readonly append: (
      runId: string,
      events: readonly RunEvent[],
    ) => Effect.Effect<boolean, RunnerError>;
    /** All events from the start, then each new one, until the last. */
    readonly follow: (runId: string) => Stream.Stream<NumberedRunEvent, RunnerError>;
  }
>()("@combraton/runner/run-log/RunLog") {}

const Row = Schema.Struct({
  number: Schema.Int,
  at: Schema.String,
  event: Schema.fromJsonString(RunEvent),
});
const readRows = Schema.decodeUnknownEffect(Schema.Array(Row));
const writeEvent = Schema.encodeEffect(Schema.fromJsonString(RunEvent));

const isLast = ({ event }: NumberedRunEvent) => event.type === "finished" || event.type === "ended";

const cannot = (message: string) => (cause: unknown) =>
  new RunnerError({ why: "failed", message, cause });

const readAfter = Effect.fnUntraced(
  function* (runId: string, number: number) {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql`
    SELECT number, at, event FROM run_events
    WHERE run_id = ${runId} AND number > ${number} ORDER BY number
  `;
    return yield* readRows(rows);
  },
  Effect.mapError(cannot("The events of this run could not be read.")),
);

const append = Effect.fnUntraced(
  function* (runId: string, events: readonly RunEvent[]) {
    const sql = yield* SqlClient.SqlClient;
    const newest = yield* sql`
    SELECT number, at, event FROM run_events
    WHERE run_id = ${runId} ORDER BY number DESC LIMIT 1
  `;
    const last = (yield* readRows(newest))[0];
    if (last !== undefined && isLast(last)) return false;
    if (events.length === 0) return true;
    const at = DateTime.formatIso(yield* DateTime.now);
    const texts = yield* Effect.forEach(events, (event) => writeEvent(event));
    const rows = texts.map(
      (event, index) => sql`(${runId}, ${(last?.number ?? 0) + index + 1}, ${at}, ${event})`,
    );
    yield* sql`INSERT INTO run_events (run_id, number, at, event) VALUES ${sql.csv(rows)}`;
    return true;
  },
  Effect.mapError(cannot("What happened in this run could not be saved.")),
);

/** All events of a run, then the new ones each time that `changed` names it. */
const follow = Effect.fnUntraced(function* (changed: PubSub.PubSub<string>, runId: string) {
  // Before the first look, so that no event falls in between.
  const news = yield* PubSub.subscribe(changed);
  let sent = 0;
  const next = Effect.gen(function* () {
    const rows = yield* readAfter(runId, sent);
    sent = rows.at(-1)?.number ?? sent;
    return rows;
  });
  const later = Stream.fromSubscription(news).pipe(
    Stream.filter((id) => id === runId),
    Stream.mapEffect(() => next),
  );
  return Stream.fromEffect(next).pipe(
    Stream.concat(later),
    Stream.flattenIterable,
    Stream.takeUntil(isLast),
  );
});

/** Keeps the events in the table `run_events` of the database it is given. */
export const layerRunLog = Layer.effect(
  RunLog,
  Effect.gen(function* () {
    const context = yield* Effect.context<SqlClient.SqlClient>();
    const here = Effect.provideContext(context);
    const oneByOne = Semaphore.makeUnsafe(1).withPermits(1);
    const changed = yield* PubSub.unbounded<string>();
    return RunLog.of({
      read: Effect.fnUntraced(function* (runId) {
        return yield* here(readAfter(runId, 0));
      }),
      append: Effect.fnUntraced(function* (runId, events) {
        const saved = yield* here(append(runId, events));
        yield* PubSub.publish(changed, runId);
        return saved;
      }, oneByOne),
      follow: (runId) => Stream.unwrap(follow(changed, runId)).pipe(Stream.provideContext(context)),
    });
  }),
);
