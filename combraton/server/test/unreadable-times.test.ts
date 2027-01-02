// A saved time that cannot be read is left out. It does not take a whole answer away.
import * as HostProcess from "@combraton-base/shared/HostProcess";
import type { ScheduleView } from "@combraton/drawing/views";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import { receiptOf } from "../src/receipt.ts";
import { linesOf } from "../src/run-log.ts";
import { scheduleText } from "../src/schedule-text.ts";
import { lookAtTold } from "../src/told-files.ts";
import { checked, numbered, runRecord, started } from "./examples.ts";
import { inDatabase } from "./old-folders.ts";
import { atNine, everyHour, scheduled, scheduleNow } from "./schedules.ts";
import { makeTestPlace } from "./testkit.ts";

const soon = "soon";
const events = numbered([started("tests"), checked(0, "")]);

const schedule: ScheduleView = {
  times: atNine,
  zone: "UTC",
  minutes: 60,
  nextAt: null,
  agreedAt: soon,
  skipped: 0,
  paused: { why: "you", text: "You paused it.", at: soon },
  lastTimes: [{ dueAt: soon, since: soon, state: "missed", count: 1, text: "Why.", run: null }],
};

const old = DateTime.makeUnsafe("2020-01-01T00:00:00.000Z");
const oldFile = { type: "File", size: 3n, mtime: Option.some(DateTime.toDate(old)) };
const disk = Layer.mergeAll(
  Path.layer,
  Layer.succeed(HostProcess.HomeDirectory, "/home/ana"),
  FileSystem.layerNoop({
    lstat: () => Effect.succeed(oldFile as unknown as FileSystem.File.Info),
  }),
);

describe("a time that cannot be read", () => {
  it("adds nothing to how long a check took", () => {
    const [first, last] = events;
    const [check] = linesOf(runRecord(), [{ ...first!, at: soon }, last!]);
    // Only a number can be sent to the page.
    expect(check?.event).toMatchObject({ type: "check", milliseconds: 0 });
  });

  it("adds nothing to how long a run took, and its receipt is there", () => {
    const run = { ...runRecord(), startedAt: soon };
    expect(receiptOf(run, events, []).milliseconds).toBe(0);
  });

  it("is named so to the agent in the chat about a workflow", () => {
    const text = scheduleText(schedule);
    expect(text).toContain("It is paused since a time that is not known and starts nothing");
    expect(text).toContain("- a time that is not known: missed.");
  });

  it.effect("does not say that a file is older than the run", () =>
    Effect.gen(function* () {
      const told = { path: "/a/plan.md", what: "", stepId: "build", number: 1, name: "Build" };
      const [file] = yield* lookAtTold([{ ...told, runBegan: soon }], null);
      expect(file).toMatchObject({ state: "there", changedSinceStart: null });
    }).pipe(Effect.provide(disk)),
  );

  it.live.each([
    { times: atNine, column: "handled_until" },
    { times: everyHour, column: "first_at" },
  ])(
    "leaves out when a schedule starts next, and its work is there: $column",
    ({ times, column }) =>
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const workId = yield* place.whileOpen((server) => scheduled(server, times));
        yield* inDatabase(place, (sql) => sql`UPDATE schedules SET ${sql(column)} = ${soon}`);
        const now = yield* place.whileOpen((server) => scheduleNow(server, workId));
        expect(now).toMatchObject({ nextAt: null, paused: null });
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
