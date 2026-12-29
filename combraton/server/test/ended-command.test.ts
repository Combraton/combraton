// What the page can say about the command of a check that ended, of a run of today and of an old one.
import { MOST_OUTPUT, type RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { endedCommand } from "../src/ended-command.ts";
import { checked, failedOnce, numbered, paused, reviewed, sentBack, started } from "./examples.ts";
import { test } from "./old-folders.ts";
import { pushAll, startWork, watchUntil } from "./testkit.ts";

const minute = (number: number) => `2026-12-24T10:${String(number).padStart(2, "0")}:00.000Z`;
const last = (events: readonly RunEvent[], round = 1) =>
  endedCommand(numbered(events), { stepId: "tests", round });

describe("the command of a check that ended", () => {
  it("has its exit code, its last lines and how long it ran", () => {
    expect(last(failedOnce)).toEqual({
      command: "npm test",
      exitCode: 1,
      output: "Tests  1 failed | 37 passed (38)",
      lastLines: { text: "Tests  1 failed | 37 passed (38)", isCut: false },
      startedAt: minute(5),
      endedAt: minute(6),
    });
  });

  it("is not there while no command of the round has ended", () => {
    expect(last([])).toBeNull();
    expect(last([started("tests")])).toBeNull();
    expect(last([started("tests"), checked(1), started("tests", 2)], 2)).toBeNull();
  });

  it("belongs to its own round", () => {
    const events = [
      started("tests"),
      checked(1, "first"),
      sentBack("tests", 2),
      started("tests", 2),
      checked(2, "second", 2),
    ];
    expect(last(events)).toMatchObject({ exitCode: 1, startedAt: minute(1), endedAt: minute(2) });
    expect(last(events, 2)).toMatchObject({
      exitCode: 2,
      lastLines: { text: "second" },
      startedAt: minute(4),
      endedAt: minute(5),
    });
  });

  it("ran from its second start, when the app was closed in the middle", () => {
    const events = [started("tests"), started("tests"), checked(0)];
    expect(last(events)).toMatchObject({ startedAt: minute(2), endedAt: minute(3) });
  });

  it("has no times when nobody saw its end", () => {
    const command = last([
      started("tests"),
      checked(null, "Closed."),
      paused("restarted", "tests"),
    ]);
    expect(command).toMatchObject({ exitCode: null, lastLines: { text: "Closed." } });
    expect(command).not.toHaveProperty("startedAt");
    expect(command).not.toHaveProperty("endedAt");
  });

  it("has its times when the person stopped it", () => {
    const command = last([started("tests"), checked(null), paused("youStopped", "tests")]);
    expect(command).toMatchObject({ startedAt: minute(1), endedAt: minute(2) });
  });

  it("shows the last lines without colours and keys, and says when the beginning is lost", () => {
    const key = `ghp_${"a1B2".repeat(9)}`;
    const text = `\u001b[31mfailed\u001b[0m\nkey ${key}\n`;
    expect(last([started("tests"), checked(1, text)])?.lastLines?.text).toMatch(/^failed\nkey /);
    expect(last([started("tests"), checked(1, text)])?.lastLines?.text).not.toContain(key);
    const long = "one line\n".repeat(MOST_OUTPUT).slice(-MOST_OUTPUT);
    expect(last([started("tests"), checked(1, long)])?.lastLines?.isCut).toBe(true);
  });
});

test(
  "a page that opens a failed check gets it all, with what the person can do now",
  Effect.fnUntraced(function* (place, server) {
    const { runId, workId } = yield* startWork(server);
    yield* pushAll(place, runId, [...reviewed, started("tests"), checked(1, "1 failed")]);
    yield* pushAll(place, runId, [paused("checkFailed", "tests")]);
    const work = yield* watchUntil(server, workId, ({ runs }) => runs[0]?.state === "paused");
    expect(work.runs[0]?.pause).toMatchObject({
      stepId: "tests",
      exitCode: 1,
      actions: ["continue", "redo", "end"],
    });
    const { command } = yield* server.stepDetails({ runId, stepId: "tests", round: null });
    expect(command).toMatchObject({
      exitCode: 1,
      lastLines: { text: "1 failed", isCut: false },
      startedAt: expect.any(String),
      endedAt: expect.any(String),
    });
  }),
);
