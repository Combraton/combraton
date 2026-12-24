import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { rows } from "../../examples/works.ts";
import { noticeFor, seenOf, stillHolds } from "./notices.ts";

const row = (change: Partial<WorkRow> = {}): WorkRow => {
  const [first] = rows;
  if (!first) throw new Error("There is no example row.");
  const running = { ...first, state: "running" as const, requests: 0, requestIds: [] };
  const quiet = { ...running, pausedRunIds: [], archived: false, title: "Retry messages" };
  return { ...quiet, now: "Codex builds.", ...change };
};

const before = seenOf(row());
const waiting = { state: "needsYou", requests: 1, requestIds: ["request-1"] } as const;
const asks = row({ ...waiting, now: "Codex asks to run rm -rf build." });
const paused = row({
  state: "paused",
  pausedRunIds: ["run-1"],
  now: "The tests still fail in shop/send.ts.",
});
const done = row({ state: "done", now: "Finished. All 3 checks passed." });

describe("telling a person who looks elsewhere", () => {
  it.each([
    ["asks", asks, "fernpost: a workflow needs you"],
    ["paused", paused, "fernpost: a workflow is paused"],
    ["finished", done, "fernpost: a workflow is finished"],
  ] as const)("says once that a run %s, in our own words only", (about, now, title) => {
    // It can stand on a locked screen, so it names the project only. The name of a work and what
    // its row says now may be an agent's words.
    expect(noticeFor(before, now, "fernpost")).toEqual({ about, title, body: "" });
    expect(noticeFor(seenOf(now), now, "fernpost")).toBeNull();
  });

  it("speaks of a workflow when the project has no name here yet", () => {
    expect(noticeFor(before, asks, null)?.title).toBe("A workflow needs you");
  });

  it("says nothing about a pause that the row does not tell of, such as the person's own", () => {
    expect(noticeFor(before, row({ state: "paused" }), "fernpost")).toBeNull();
  });

  it("tells a pause of the second path while the first is paused, and none twice", () => {
    const both = { ...paused, pausedRunIds: ["run-1", "run-2"] };
    expect(noticeFor(seenOf(paused), both, "fernpost")?.about).toBe("paused");
    // The first stays paused while the second asks and is answered: that pause is old news.
    const asking = { ...paused, state: "needsYou" as const, requests: 1, requestIds: ["r"] };
    expect(noticeFor(seenOf(asking), paused, "fernpost")).toBeNull();
    // A run that goes on and pauses again is told again.
    expect(noticeFor(seenOf(row()), paused, "fernpost")?.about).toBe("paused");
  });

  it("says nothing about a row it has not seen before, or an archived one", () => {
    expect(noticeFor(undefined, paused, "fernpost")).toBeNull();
    expect(noticeFor(before, { ...paused, archived: true }, "fernpost")).toBeNull();
  });

  it("takes a notice back once what it said is no longer so", () => {
    expect([stillHolds("asks", asks), stillHolds("asks", row())]).toEqual([true, false]);
    expect([stillHolds("paused", paused), stillHolds("paused", row())]).toEqual([true, false]);
    expect([stillHolds("finished", done), stillHolds("finished", row())]).toEqual([true, false]);
    expect(stillHolds("asks", { ...asks, archived: true })).toBe(false);
  });
});
