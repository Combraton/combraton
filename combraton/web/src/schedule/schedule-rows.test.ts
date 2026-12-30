import type { ScheduleView, WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { scheduleOn } from "../../examples/schedules.ts";
import { rowOf, works } from "../../examples/works.ts";
import { inOrder, restWords } from "./schedule-rows.ts";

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

describe("what the sidebar says of a work with a schedule", () => {
  it("is the next time while nothing goes on", () => {
    // Where the test runs on another clock, the zone stands behind it.
    for (const state of ["draft", "done", "ended"] as const) {
      expect(restWords(row({ state }), now)).toMatch(
        /^Next: tomorrow, 09:00( \(Asia\/Kolkata\))?$/,
      );
    }
  });

  it("is why it is paused", () => {
    expect(restWords(row({ schedule: pausedBy("drawingChanged") }), now)).toBe(
      "Paused, the drawing changed",
    );
    // "Paused" alone is the word of a run that stands still.
    expect(restWords(row({ schedule: pausedBy("you") }), now)).toBe("Schedule paused");
  });

  it("is nothing while the state of the work says more", () => {
    for (const state of ["running", "needsYou", "paused", "drawing", "couldNotDraw"] as const) {
      expect(restWords(row({ state }), now)).toBeNull();
    }
    expect(restWords(row({ requests: 1 }), now)).toBeNull();
    const { schedule: _none, ...without } = row({});
    expect(restWords(without, now)).toBeNull();
  });

  it("never names a time that is over, as an old row of a computer that is off would", () => {
    expect(restWords(row({}), Date.parse(nextAt) + 1000)).toBeNull();
  });
});

describe("the order on the page", () => {
  it("has first what paused itself, then the next to start, and last what the person paused", () => {
    const later = { ...on, nextAt: "2027-01-04T03:30:00Z" };
    const all = [pausedBy("you"), later, on, pausedBy("cannotStart")];
    const order = inOrder(all.map((schedule) => ({ schedule })));
    expect(order.map(({ schedule }) => all.indexOf(schedule))).toEqual([3, 2, 1, 0]);
  });
});
