// A schedule beside the other ways to begin again: a run that the person starts now, and a copy of the
// work with a new goal.
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { onServer } from "./more-runs.ts";
import { withLint } from "./plans.ts";
import {
  atNine,
  lastRun,
  lines,
  lookAt,
  scheduled,
  scheduleNow,
  shown,
  switchOn,
} from "./schedules.ts";
import { pushAll, runStateIs, type TestPlace, watchUntil } from "./testkit.ts";

/** The person ends this run, so that another one can begin. */
const endIt = Effect.fnUntraced(function* (
  place: TestPlace,
  server: Handlers,
  workId: string,
  runId: string,
) {
  yield* server.endRun({ runId });
  yield* pushAll(place, runId, [{ type: "ended" }]);
  yield* watchUntil(server, workId, runStateIs("ended"));
});

onServer(
  "a run that the person starts now uses up no time, has no limit, and changes no schedule",
  Effect.fnUntraced(function* (place, server) {
    const workId = yield* scheduled(server);
    const before = yield* scheduleNow(server, workId);
    const first = yield* server.startRun({ workId, seen: 1 });
    yield* endIt(place, server, workId, first.runId);
    const { runId } = yield* server.runAgain({ workId, seen: 1, number: 2 });
    expect(yield* scheduleNow(server, workId)).toEqual(before);
    yield* endIt(place, server, workId, runId);
    expect(yield* scheduleNow(server, workId)).toEqual(before);
    // The time that was to come has its own run.
    yield* lookAt(place, "28 09:00:03");
    yield* lastRun(server, workId, 3);
    expect(yield* lines(server, workId)).toEqual(["28 09:00 started: It started in time."]);
  }),
);

onServer(
  "a copy with a new goal has no schedule of the old work, and gets its own as a draft",
  Effect.fnUntraced(function* (place, server) {
    const workId = yield* scheduled(server);
    const goal = "The same for the mails.";
    const copy = (yield* server.copyWork({ workId, seen: 1, goal })).workId;
    expect(yield* shown(server, copy)).not.toHaveProperty("schedule");
    yield* lookAt(place, "28 09:00:03");
    yield* lastRun(server, workId, 1);
    yield* lastRun(server, copy, 0);

    const { agree, since } = yield* server.toSchedule({ workId: copy, times: atNine });
    expect(agree.goal).toBe(goal);
    expect(since).toBeNull();
    yield* switchOn(server, copy);
    yield* lookAt(place, "29 09:00:03");
    yield* lastRun(server, copy, 1);
  }),
);

onServer(
  "another goal is told as that, and the drawing is not said to be changed back",
  Effect.fnUntraced(function* (place, server) {
    const old = yield* scheduled(server);
    const { workId } = yield* server.copyWork({ workId: old, seen: 1, goal: "A slip." });
    yield* switchOn(server, workId);
    const told = Effect.fnUntraced(function* (at: string) {
      yield* lookAt(place, at);
      const { since } = yield* server.toSchedule({ workId, times: atNine });
      return { text: (yield* scheduleNow(server, workId)).paused?.text, changes: since?.changes };
    });
    yield* server.changeCopyGoal({ workId, seen: 1, goal: "No slip." });
    const ofGoal = "The goal that its agents get is another one now.";
    expect(yield* told("28 08:10")).toEqual({ text: "The goal has changed.", changes: [ofGoal] });
    // Then the drawing too: both are said.
    yield* server.changeWorkflow({ workId, basedOn: 2, workflow: withLint, values: {} });
    const { text, changes = [] } = yield* told("28 08:20");
    expect(text).toMatch(/^.+ The goal has changed\.$/);
    expect(changes.length).toBeGreaterThan(1);
    expect(changes).toContain(ofGoal);
    expect(`${text} ${changes.join()}`).not.toContain("changed back");
  }),
);
