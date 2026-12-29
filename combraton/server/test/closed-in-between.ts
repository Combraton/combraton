// A run whose drawing was to change when the app was closed, for the tests of its unread log.
import { RunnerError } from "@combraton/runner";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { answers, asks, proved, started } from "./examples.ts";
import { inDatabase } from "./old-folders.ts";
import { more } from "./plans.ts";
import { pushAll, startWork, type TestPlace, watchUntil } from "./testkit.ts";

/** The run goes on after its end, with one step more. */
export const wentOn = { type: "wentOn", workflow: more, words: "", proposedBy: "person" } as const;
/** The run came to its end by itself. */
export const end = { type: "finished" } as const;
/** What everything answers that needs a log which cannot be read. */
export const lost = new RunnerError({ why: "failed", message: "The log cannot be read." });

/** Takes the log of a run away, and gives what puts it back. The runner needs it for an end too. */
export const withoutLog = ({ log, runs }: TestPlace, runId: string, answer = Effect.fail(lost)) => {
  const { read } = log;
  const { endRun } = runs;
  Object.assign(log, { read: (id: string) => (id === runId ? answer : read(id)) });
  Object.assign(runs, { endRun: () => answer });
  return () => {
    Object.assign(log, { read });
    Object.assign(runs, { endRun });
  };
};

/** Says of a run that its drawing was to change, and that nobody read what came of it. */
export const mark = (sql: SqlClient.SqlClient, runId: string) =>
  sql`UPDATE runs SET seen_json = json_set(seen_json, '$.goingOn', json('true'))
    WHERE run_id = ${runId}`;

/** A run that had its end, and an order to change it that the app did not see the answer of. */
export const closedInBetween = Effect.fnUntraced(function* (place: TestPlace, isEndSeen: boolean) {
  const work = yield* place.whileOpen(
    Effect.fnUntraced(function* (server) {
      const begun = yield* startWork(server);
      yield* pushAll(place, begun.runId, [...proved, started("decide"), asks, answers(0)]);
      if (isEndSeen) yield* pushAll(place, begun.runId, [end]);
      yield* watchUntil(server, begun.workId, ({ runs, state }) =>
        isEndSeen ? state === "done" : runs[0]?.steps[3]?.state === "done",
      );
      if (isEndSeen) yield* server.receipt({ runId: begun.runId });
      return begun;
    }),
  );
  if (!isEndSeen) yield* pushAll(place, work.runId, [end]);
  yield* inDatabase(place, (sql) => mark(sql, work.runId));
  return work;
});
