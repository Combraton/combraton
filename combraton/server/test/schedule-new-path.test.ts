// A run of a schedule that the person goes on with as a new path is still that run: what it asks comes
// from the schedule, and the times are skipped because of it.
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { answers, asks, proved, started } from "./examples.ts";
import { finished, onServer } from "./more-runs.ts";
import { everyHour, lastRun, lines, lookAt, scheduled, scheduleNow } from "./schedules.ts";
import { lastStart } from "./second-path.ts";
import { pushAll, runStateIs, watchUntil } from "./testkit.ts";

onServer(
  "a new path keeps the line of its start and the count, however many times were skipped",
  Effect.fnUntraced(function* (place, server) {
    const workId = yield* scheduled(server, everyHour);
    yield* lookAt(place, "28 09:00:03");
    const { runId } = yield* lastStart(place, yield* lastRun(server, workId, 1));
    yield* pushAll(place, runId, [...proved, started("decide"), asks]);
    yield* watchUntil(server, workId, runStateIs("needsYou"));
    yield* lookAt(place, "28 10:00:02");
    yield* pushAll(place, runId, [answers(0), finished]);
    yield* watchUntil(server, workId, runStateIs("done"));

    const from = { runId, stepId: "tests", kind: "branch", note: "", by: null } as const;
    const second = yield* server.branchFrom(from);
    yield* lastStart(place, second.runId);
    yield* pushAll(place, second.runId, [started("decide"), asks]);
    yield* watchUntil(server, workId, ({ runs }) =>
      runs.some((run) => run.runId === second.runId && run.state === "needsYou"),
    );
    for (const hour of [11, 12, 13, 14, 15]) yield* lookAt(place, `28 ${hour}:00:02`);

    const { skipped, lastTimes } = yield* scheduleNow(server, workId);
    // One of them was skipped while the first path was open.
    expect(skipped).toBe(6);
    expect((yield* lines(server, workId)).at(-1)).toMatch(/^28 09:00 started/);
    // So a list that knows no paths says that this start needs the person.
    expect(lastTimes.at(-1)?.run).toEqual({ runId, number: 1, state: "needsYou" });
  }),
);
