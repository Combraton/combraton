import type { DueTime, ScheduleView, WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { scheduleOn } from "../../examples/schedules.ts";
import { rowOf, works } from "../../examples/works.ts";
import { inOrder, needsOf, restLine } from "./schedule-rows.ts";

// A Tuesday, 21:30 in India.
const now = Date.parse("2026-12-29T16:00:00Z");
const zone = "Asia/Kolkata";
const nextAt = "2026-12-30T03:30:00Z";

const on: ScheduleView = { ...scheduleOn, zone, nextAt };
const pausedBy = (why: NonNullable<ScheduleView["paused"]>["why"]): ScheduleView => ({
  ...on,
  nextAt: null,
  paused: { why, text: "", at: nextAt },
});

function row(change: Partial<WorkRow>): WorkRow {
  const work = works.get("schedule-on");
  if (!work) throw new Error("The example is gone.");
  return { ...rowOf(work), state: "done", schedule: on, ...change };
}

// Where the test runs on another clock, the zone stands behind it.
const nextTime = expect.stringMatching(/^Next: tomorrow, 09:00( \(Asia\/Kolkata\))?$/);

const last = (state: DueTime["state"], count = 1): ScheduleView => ({
  ...on,
  lastTimes: [{ dueAt: nextAt, since: nextAt, state, count, text: "Why.", run: null }],
});

describe("what the sidebar says of a work with a schedule", () => {
  it.each(["draft", "done"] as const)("is the next time while it is %s", (state) => {
    expect(restLine(row({ state }), now)).toEqual({ look: null, words: nextTime });
  });

  it("is first that the last run was ended, by the person or at its limit, and then the next time", () => {
    const ended = { word: "Ended", tone: "quiet" };
    for (const schedule of [on, last("stoppedAtLimit")]) {
      const line = restLine(row({ state: "ended", schedule }), now);
      expect(line).toEqual({ look: ended, words: nextTime });
    }
    expect(restLine(row({ state: "ended", schedule: pausedBy("drawingChanged") }), now)).toEqual({
      look: ended,
      words: "Paused, the drawing changed",
    });
  });

  it.each([
    ["refused", 1, { word: "Did not start", tone: "failed" }],
    ["missed", 1, { word: "Missed", tone: "quiet" }],
    ["missed", 3, { word: "Missed 3 times", tone: "quiet" }],
  ] as const)("is first that the last time was %s (%i)", (state, count, look) => {
    const line = restLine(row({ schedule: last(state, count) }), now);
    expect(line).toEqual({ look, words: nextTime });
  });

  it.each(["started", "skipped"] as const)(
    "is only the next time after one that was %s",
    (state) => {
      expect(restLine(row({ schedule: last(state) }), now)).toEqual({
        look: null,
        words: nextTime,
      });
    },
  );

  it.each([
    ["drawingChanged", "Paused, the drawing changed"],
    ["folderSetupChanged", "Paused, the folder setup changed"],
    ["archived", "Paused, it was archived"],
    ["cannotStart", "Paused, it could not start"],
    // "Paused" alone is the word of a run that stands still.
    ["you", "Schedule paused"],
  ] as const)("is why it is paused: %s", (why, words) => {
    expect(restLine(row({ schedule: pausedBy(why) }), now)).toEqual({ look: null, words });
    // The time that was refused is the reason of the pause, so it is not said twice.
    const schedule = { ...pausedBy(why), lastTimes: last("refused").lastTimes };
    expect(restLine(row({ schedule }), now)).toEqual({ look: null, words });
  });

  it.each(["running", "needsYou", "paused", "drawing", "couldNotDraw"] as const)(
    "is nothing while it is %s, because its state says more",
    (state) => {
      expect(restLine(row({ state }), now)).toBeNull();
    },
  );

  it("is nothing while a question waits, or without a schedule", () => {
    expect(restLine(row({ requests: 1 }), now)).toBeNull();
    const { schedule: _none, ...without } = row({});
    expect(restLine(without, now)).toBeNull();
  });

  it("never names a time that is over, as an old row of a computer that is off would", () => {
    expect(restLine(row({}), Date.parse(nextAt) + 1000)).toBeNull();
  });
});

describe("what the page says of a run that needs the person", () => {
  const words = "“Tests” failed. Decide how to go on.";
  const paused = { state: "paused", pausedRunIds: ["run-1"], now: words } as const;

  it("is what the run says, while it asks or paused by itself", () => {
    expect(needsOf(row({ state: "needsYou", requests: 1, now: words }))).toBe(words);
    expect(needsOf(row(paused))).toBe(words);
  });

  it("is nothing while it works, after its end, or when the person stopped it", () => {
    for (const state of ["running", "done", "ended", "draft"] as const) {
      expect(needsOf(row({ state, now: words }))).toBeNull();
    }
    expect(needsOf(row({ ...paused, pausedRunIds: [] }))).toBeNull();
  });
});

describe("the order on the page", () => {
  it("has first what paused itself, then the next to start, and last what the person paused", () => {
    const later = { ...on, nextAt: "2027-01-04T03:30:00Z" };
    const all = [pausedBy("you"), later, on, pausedBy("cannotStart")];
    const order = inOrder(all.map((schedule) => ({ schedule })));
    expect(order.map(({ schedule }) => all.indexOf(schedule))).toEqual([3, 2, 1, 0]);
  });

  it("has one that starts nothing, because its time cannot be read, before all that start", () => {
    const stuck = { ...on, nextAt: null, agreedAt: "2027-02-01T03:30:00Z" };
    const order = inOrder([on, stuck].map((schedule) => ({ schedule })));
    expect(order[0]?.schedule).toBe(stuck);
  });
});
