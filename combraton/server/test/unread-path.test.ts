// A work with two paths, and the log of one of them cannot be read.
import type { WorkView } from "@combraton/drawing/views";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { lost, mark } from "./closed-in-between.ts";
import { inDatabase } from "./old-folders.ts";
import { finish, lastStart } from "./second-path.ts";
import { makeTestPlace, watchUntil } from "./testkit.ts";

it.live.each(["first", "second"] as const)(
  "an unread log of the %s path keeps back only what needs that path",
  (unread) =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const ids = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const first = yield* finish(place, server);
          const from = { stepId: "review", kind: "branch", note: "", by: null } as const;
          const second = yield* server.branchFrom({ runId: first.runId, ...from });
          yield* lastStart(place, second.runId);
          return { workId: first.workId, first: first.runId, second: second.runId };
        }),
      );
      yield* inDatabase(place, (sql) => mark(sql, ids[unread]));
      const { read } = place.log;
      Object.assign(place.log, {
        read: (id: string) => (id === ids[unread] ? Effect.fail(lost) : read(id)),
      });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const isLost = ({ runs }: WorkView) =>
            runs.some(({ runId, pause }) => runId === ids[unread] && pause !== null);
          yield* watchUntil(server, ids.workId, isLost);
          const name = unread === "first" ? "the first path" : "the new path";
          const message = `Combraton has not read yet how far ${name} of this work is.`;
          const { workId } = ids;
          const send = { seen: "", title: "Mend it", body: "Mended", uncommittedToo: false };
          const callsFor = (runId: string) => [
            Effect.asVoid(server.toMerge({ runId })),
            Effect.asVoid(server.toBranch({ runId })),
            Effect.asVoid(server.toPullRequest({ runId })),
            Effect.asVoid(server.openPullRequest({ runId, ...send })),
          ];
          const calls = [
            ...callsFor(ids[unread]),
            Effect.asVoid(server.archiveWork({ workId, archived: true })),
          ];
          for (const call of calls) {
            expect((yield* Effect.flip(call)).message).toBe(message);
          }
          const other = unread === "first" ? ids.second : ids.first;
          // The app was ended in a merge of this one, and has to ask first what became of it.
          yield* inDatabase(
            place,
            (sql) => sql`UPDATE runs SET seen_json = json_set(seen_json, '$.merging', json('true'))
              WHERE run_id = ${other}`,
          );
          for (const call of callsFor(other)) {
            const answer = yield* Effect.exit(call);
            expect(JSON.stringify(answer)).not.toContain(message);
          }
          yield* server.endRun({ runId: other });
          // The first one was over already, so there is nothing to order.
          const orders = yield* place.runner.orders;
          const isOrdered = orders.some((one) => one.order === "endRun" && one.input === other);
          expect(isOrdered).toBe(unread === "first");
        }),
      );
    }).pipe(Effect.scoped),
);
