import { youStopped } from "@combraton/drawing";
import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { rows } from "../../examples/works.ts";
import { noticeFor, seenOf, stillHolds } from "./notices.ts";

const row = (change: Partial<WorkRow> = {}): WorkRow => {
  const [first] = rows;
  if (!first) throw new Error("There is no example row.");
  const running = { ...first, state: "running" as const, requests: 0, requestIds: [] };
  return { ...running, archived: false, title: "Retry messages", now: "Codex builds.", ...change };
};

const before = seenOf(row());
const waiting = { state: "needsYou", requests: 1, requestIds: ["request-1"] } as const;
const asks = row({ ...waiting, now: "Codex asks to run rm -rf build." });
const paused = row({ state: "paused", now: "The tests still fail in shop/send.ts." });
const done = row({ state: "done", now: "Finished. All 3 checks passed." });

describe("telling a person who looks elsewhere", () => {
  it.each([
    ["asks", asks, "A workflow needs you"],
    ["paused", paused, "A workflow is paused"],
    ["finished", done, "A workflow is finished"],
  ] as const)("says once that a run %s, in our own words only", (about, now, title) => {
    // The name of the work, never what the row says now: that may quote a command or a path.
    expect(noticeFor(before, now)).toEqual({ about, title, body: "Retry messages" });
    expect(noticeFor(seenOf(now), now)).toBeNull();
  });

  it("says nothing about the person's own Stop", () => {
    const stopped = row({ state: "paused", now: youStopped("Build the retry queue") });
    expect(noticeFor(before, stopped)).toBeNull();
  });

  it("says nothing about a row it has not seen before, or an archived one", () => {
    expect(noticeFor(undefined, paused)).toBeNull();
    expect(noticeFor(before, { ...paused, archived: true })).toBeNull();
  });

  it("takes a notice back once what it said is no longer so", () => {
    expect([stillHolds("asks", asks), stillHolds("asks", row())]).toEqual([true, false]);
    expect([stillHolds("paused", paused), stillHolds("paused", row())]).toEqual([true, false]);
    expect([stillHolds("finished", done), stillHolds("finished", row())]).toEqual([true, false]);
    expect(stillHolds("asks", { ...asks, archived: true })).toBe(false);
  });
});
