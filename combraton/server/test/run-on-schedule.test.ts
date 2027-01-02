// What happens at a due time: a run like the person's own, or one line that says why there is none.
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { answers, asks, paused, proved, started, workflow } from "./examples.ts";
import { finished, onServer } from "./more-runs.ts";
import { change, takeChanges, withLint } from "./plans.ts";
import {
  atNine,
  everyHour,
  lastRun,
  lines,
  lookAt,
  runsOf,
  scheduled,
  scheduleNow,
  shown,
  switchOn,
} from "./schedules.ts";
import { lastStart } from "./second-path.ts";
import { createWork, projectId, pushAll, runStateIs, setup, watchUntil } from "./testkit.ts";

describe("at its time", () => {
  onServer(
    "a run starts that is the same as one that the person starts",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      yield* lookAt(place, "28 09:00:03");
      const runId = yield* lastRun(server, workId, 1);
      const byClock = yield* lastStart(place, runId);
      const other = yield* createWork(server);
      const own = yield* server.startRun({ workId: other.workId, seen: 1 });
      const byPerson = yield* lastStart(place, own.runId);
      expect({ ...byClock, runId: "", folder: "" }).toEqual({ ...byPerson, runId: "", folder: "" });
      expect((yield* runsOf(server, workId))[0]?.dueAt).toBe("2026-12-28T09:00:00.000Z");
      expect((yield* runsOf(server, other.workId))[0]).not.toHaveProperty("dueAt");
      expect(yield* lines(server, workId)).toEqual(["28 09:00 started: It started in time."]);
    }),
  );

  onServer(
    "one due time starts one run, however often somebody looks",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      place.clock.now = "2026-12-28T09:00:03Z";
      yield* Effect.all([place.clock.look, place.clock.look], { concurrency: 2 });
      yield* lookAt(place, "28 09:00:08");
      const runId = yield* lastRun(server, workId, 1);
      yield* server.endRun({ runId });
      yield* pushAll(place, runId, [{ type: "ended" }]);
      yield* watchUntil(server, workId, runStateIs("ended"));
      yield* lookAt(place, "28 09:00:13");
      yield* lastRun(server, workId, 1);
      yield* lookAt(place, "29 09:00:01");
      yield* lastRun(server, workId, 2);
    }),
  );

  onServer(
    "a run never answers or merges by itself, and the next times wait for the person",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server, everyHour);
      yield* lookAt(place, "28 09:00:03");
      const { runId } = yield* lastStart(place, yield* lastRun(server, workId, 1));
      yield* pushAll(place, runId, [...proved, started("decide"), asks]);
      yield* watchUntil(server, workId, runStateIs("needsYou"));
      for (const hour of ["10", "11", "12"]) yield* lookAt(place, `28 ${hour}:00:02`);
      yield* lastRun(server, workId, 1);
      expect(yield* scheduleNow(server, workId)).toMatchObject({ skipped: 3 });
      expect((yield* lines(server, workId))[0]).toBe(
        "28 12:00 skipped: Run 1 still waited for your answer, so no other one started.",
      );
      const orders = (yield* place.runner.orders).map(({ order }) => order);
      expect(orders).toEqual(["start"]);
      yield* pushAll(place, runId, [answers(0), finished]);
      const { runs, schedule } = yield* watchUntil(server, workId, runStateIs("done"));
      expect(runs[0]?.mergedAt).toBeNull();
      expect(schedule?.skipped).toBe(0);
      yield* lookAt(place, "28 13:00:02");
      yield* lastRun(server, workId, 2);
    }),
  );

  onServer(
    "the line of a run that waits stays, however many times were skipped since",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server, everyHour);
      yield* lookAt(place, "28 09:00:03");
      const { runId } = yield* lastStart(place, yield* lastRun(server, workId, 1));
      yield* pushAll(place, runId, [...proved, started("decide"), asks]);
      yield* watchUntil(server, workId, runStateIs("needsYou"));
      for (const hour of [10, 11, 12, 13, 14, 15]) yield* lookAt(place, `28 ${hour}:00:02`);
      expect(yield* scheduleNow(server, workId)).toMatchObject({ skipped: 6 });
      const said = (yield* lines(server, workId)).map((line) => line.split(":00 ")[0]);
      expect(said).toEqual(["28 15", "28 14", "28 13", "28 12", "28 09"]);
      // Once it is over, the last five are the last five.
      yield* pushAll(place, runId, [answers(0), finished]);
      yield* watchUntil(server, workId, runStateIs("done"));
      expect((yield* lines(server, workId)).at(-1)).toMatch(/^28 11:00 skipped/);
    }),
  );

  onServer(
    "the person's own run keeps it back too, and one that stands still",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server, everyHour);
      const { runId } = yield* server.startRun({ workId, seen: 1 });
      yield* watchUntil(server, workId, runStateIs("running"));
      yield* lookAt(place, "28 09:00:03");
      yield* pushAll(place, runId, [started("build"), paused("agentFailed", "build")]);
      yield* watchUntil(server, workId, runStateIs("paused"));
      yield* lookAt(place, "28 10:00:03");
      yield* lastRun(server, workId, 1);
      expect(yield* lines(server, workId)).toEqual([
        "28 10:00 skipped: Run 1 stood still, so no other one started.",
        "28 09:00 skipped: Run 1 was still at work, so no other one started.",
      ]);
    }),
  );

  onServer(
    "nothing starts when an agent is not signed in, and the next time tries again",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      place.agents.ready = ["codex"];
      yield* lookAt(place, "28 09:00:03");
      yield* lastRun(server, workId, 0);
      expect(yield* lines(server, workId)).toEqual([
        "28 09:00 refused: Claude Code could not work: not installed, switched off or not signed in.",
      ]);
      expect((yield* scheduleNow(server, workId)).nextAt).toBe("2026-12-29T09:00:00.000Z");
      place.agents.ready = ["codex", "claude"];
      yield* lookAt(place, "29 09:00:03");
      yield* lastRun(server, workId, 1);
    }),
  );
});

describe("a schedule pauses by itself", () => {
  onServer(
    "when the drawing is another one than the person agreed to, and says what is different",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      const steps = workflow.steps.map((step) =>
        step.kind === "check" ? { ...step, command: "npm run all" } : step,
      );
      const other = { ...workflow, steps };
      yield* server.changeWorkflow({ workId, basedOn: 1, workflow: other, values: {} });
      yield* lookAt(place, "28 09:00:03");
      yield* lastRun(server, workId, 0);
      const { paused: pause, nextAt } = yield* scheduleNow(server, workId);
      expect(nextAt).toBeNull();
      expect(pause).toMatchObject({ why: "drawingChanged" });
      expect(pause?.text).toContain("npm run all");
      yield* switchOn(server, workId);
      yield* lookAt(place, "29 09:00:03");
      yield* lastRun(server, workId, 1);
    }),
  );

  onServer(
    "when the person changed the drawing in a run that the schedule started",
    Effect.fnUntraced(function* (place, server) {
      takeChanges(place, "planChanged");
      const workId = yield* scheduled(server);
      yield* lookAt(place, "28 09:00:03");
      const { runId } = yield* lastStart(place, yield* lastRun(server, workId, 1));
      yield* pushAll(place, runId, proved);
      yield* change(runId);
      yield* watchUntil(server, workId, ({ version }) => version === 2);
      yield* lookAt(place, "28 09:01");
      const { paused: pause } = yield* scheduleNow(server, workId);
      expect(pause).toMatchObject({ why: "drawingChanged" });
      expect(pause?.text).toBe(
        "You are no longer asked at the end, and 1 more change. It was changed in run 1.",
      );
      expect((yield* shown(server, workId)).workflow).toEqual(withLint);
    }),
  );

  onServer(
    "when another command would get the folder ready",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      yield* server.saveProjectSetup({ projectId, setup: { ...setup, prepareCommand: "make" } });
      yield* lookAt(place, "28 09:00:03");
      yield* lastRun(server, workId, 0);
      expect((yield* scheduleNow(server, workId)).paused).toMatchObject({
        why: "folderSetupChanged",
        text: "The command that gets a new folder ready is “make” now.",
      });
    }),
  );

  onServer(
    "when its work goes to the archive, and it does not wake up with it",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      yield* server.archiveWork({ workId, archived: true });
      yield* lookAt(place, "28 09:00:03");
      yield* server.archiveWork({ workId, archived: false });
      yield* lookAt(place, "29 09:00:03");
      yield* lastRun(server, workId, 0);
      // Still true when it is out again.
      expect((yield* scheduleNow(server, workId)).paused).toMatchObject({
        why: "archived",
        text: "This work was put in the archive.",
      });
    }),
  );

  onServer(
    "when its project is gone, with what helps",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server, atNine);
      Object.assign(place.projects, { folderOf: () => Effect.succeed(null) });
      yield* lookAt(place, "28 09:00:03");
      yield* lastRun(server, workId, 0);
      const { paused: pause, lastTimes } = yield* scheduleNow(server, workId);
      expect(pause).toMatchObject({ why: "cannotStart" });
      expect(pause?.text).toContain("This project is no longer here.");
      expect(lastTimes).toMatchObject([{ state: "refused", run: null }]);
    }),
  );
});
