// The person makes a schedule, changes it, pauses it and removes it.
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { workflow } from "./examples.ts";
import { onServer } from "./more-runs.ts";
import {
  atNine,
  everyHour,
  lastRun,
  lines,
  lookAt,
  scheduled,
  scheduleNow,
  shown,
  switchOn,
} from "./schedules.ts";
import { createWork, goal, projectId, setup, startWork } from "./testkit.ts";

const withBlank = {
  ...workflow,
  blanks: [{ id: "command", ask: "Which command?", example: "npm test" }],
  steps: workflow.steps.map((step) =>
    step.kind === "check" ? { ...step, command: "{{command}}" } : step,
  ),
} as const;

describe("before a schedule is switched on", () => {
  onServer(
    "the person reads the goal, every command, the copied files and the next time",
    Effect.fnUntraced(function* (place, server) {
      yield* server.saveProjectSetup({ projectId, setup });
      const { workId } = yield* createWork(server);
      expect(yield* server.toSchedule({ workId, times: atNine })).toEqual({
        agree: {
          version: 1,
          folder: place.project,
          commands: [
            { stepId: null, command: "npm ci" },
            { stepId: "tests", command: "npm test" },
          ],
          copyFiles: [".env"],
          goal,
        },
        zone: "UTC",
        nextAt: "2026-12-28T09:00:00.000Z",
        since: null,
      });
      expect(yield* shown(server, workId)).not.toHaveProperty("schedule");
    }),
  );

  onServer(
    "a project that was never set up is refused",
    Effect.fnUntraced(function* (_place, server) {
      const { workId } = yield* createWork(server);
      const refused = yield* Effect.flip(server.toSchedule({ workId, times: atNine }));
      expect(refused.reason).toBe("setupNeeded");
    }),
  );

  onServer(
    "a drawing with a blank that nobody filled is refused",
    Effect.fnUntraced(function* (_place, server) {
      yield* server.saveProjectSetup({ projectId, setup });
      const from = { kind: "workflow", workflow: withBlank } as const;
      const { workId } = yield* server.createWork({ projectId, goal: "Go", from, chatId: null });
      const refused = yield* Effect.flip(server.toSchedule({ workId, times: atNine }));
      expect(refused).toMatchObject({ reason: "cannotRun" });
      expect(refused.nextAction).toBe("Mend this in the drawing, then switch the schedule on.");
    }),
  );

  onServer(
    "nothing is saved when the person read something else than what would run",
    Effect.fnUntraced(function* (_place, server) {
      yield* server.saveProjectSetup({ projectId, setup });
      const { workId } = yield* createWork(server);
      const times = atNine;
      const { agree } = yield* server.toSchedule({ workId, times });
      const save = server.saveSchedule({ workId, times, minutes: 60, agree });
      yield* server.saveProjectSetup({ projectId, setup: { ...setup, prepareCommand: "make" } });
      expect((yield* Effect.flip(save)).message).toBe(
        "The drawing, its goal or a command has changed since you read it, so nothing was switched on.",
      );
      const unread = { ...agree, commands: [] };
      const blind = server.saveSchedule({ workId, times, minutes: 60, agree: unread });
      expect((yield* Effect.flip(blind)).reason).toBe("notNow");
      expect(yield* shown(server, workId)).not.toHaveProperty("schedule");
    }),
  );
});

describe("a schedule", () => {
  onServer(
    "is on the page of its work and starts nothing before its time",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      yield* lookAt(place, "28 08:59:59");
      expect(yield* scheduleNow(server, workId)).toEqual({
        times: atNine,
        zone: "UTC",
        minutes: 60,
        nextAt: "2026-12-28T09:00:00.000Z",
        paused: null,
        agreedAt: "2026-12-28T08:00:00.000Z",
        lastTimes: [],
        skipped: 0,
      });
      yield* lastRun(server, workId, 0);
    }),
  );

  onServer(
    "goes on in its hours when only the limit changes",
    Effect.fnUntraced(function* (place, server) {
      const every = { kind: "hours", every: 5, firstAt: "09:00" } as const;
      const workId = yield* scheduled(server, every);
      place.clock.now = "2026-12-28T12:00:00Z";
      const next = "2026-12-28T14:00:00.000Z";
      // The person reads the time that will be, and not the first one of a new schedule.
      expect(yield* server.toSchedule({ workId, times: every })).toMatchObject({ nextAt: next });
      yield* switchOn(server, workId, every, 30);
      // The time at nine was before the change, and nobody had looked at it yet.
      yield* lookAt(place, "28 12:00:05");
      expect(yield* lines(server, workId)).toEqual([
        "28 09:00 missed: This computer slept, or its clock was put forward.",
      ]);
      expect(yield* scheduleNow(server, workId)).toMatchObject({
        minutes: 30,
        nextAt: next,
      });
    }),
  );

  onServer(
    "starts nothing while the person paused it, and does not call that missed",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      yield* server.pauseSchedule({ workId });
      const paused = yield* scheduleNow(server, workId);
      expect(paused).toMatchObject({ nextAt: null, paused: { why: "you" } });
      yield* lookAt(place, "28 09:00:03");
      yield* lookAt(place, "30 12:00");
      yield* lastRun(server, workId, 0);
      yield* switchOn(server, workId);
      yield* lookAt(place, "30 12:00:05");
      expect(yield* scheduleNow(server, workId)).toMatchObject({
        paused: null,
        nextAt: "2026-12-31T09:00:00.000Z",
        lastTimes: [],
      });
    }),
  );

  onServer(
    "is gone when it is removed, and its run goes on",
    Effect.fnUntraced(function* (place, server) {
      const workId = yield* scheduled(server);
      yield* lookAt(place, "28 09:00:03");
      yield* lastRun(server, workId, 1);
      yield* server.removeSchedule({ workId });
      yield* server.removeSchedule({ workId });
      expect(yield* shown(server, workId)).toMatchObject({ state: "running" });
      expect(yield* shown(server, workId)).not.toHaveProperty("schedule");
      yield* lookAt(place, "29 09:00:03");
      yield* lastRun(server, workId, 1);
    }),
  );

  onServer(
    "cannot be paused where there is none, and needs no first run",
    Effect.fnUntraced(function* (_place, server) {
      const { workId } = yield* startWork(server);
      expect((yield* Effect.flip(server.pauseSchedule({ workId }))).reason).toBe("notFound");
      yield* switchOn(server, workId, everyHour);
      expect((yield* scheduleNow(server, workId)).times).toEqual(everyHour);
    }),
  );
});
