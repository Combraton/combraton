import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { rows } from "../../examples/works.ts";
import { noticeFor, seenOf } from "./notices.ts";

const row = (change: Partial<WorkRow> = {}): WorkRow => {
  const [first] = rows;
  if (!first) throw new Error("There is no example row.");
  const running = { ...first, state: "running" as const, requests: 0, archived: false };
  return { ...running, title: "Retry messages", now: "Codex builds.", ...change };
};

const before = seenOf(row());

describe("telling a person who looks elsewhere", () => {
  it("says so when something new waits for an answer", () => {
    const asks = row({ state: "needsYou", requests: 1, now: "Codex asks for your permission." });
    expect(noticeFor(before, asks)).toEqual({
      title: "A workflow needs you",
      body: "Retry messages. Codex asks for your permission.",
    });
    expect(noticeFor(seenOf(asks), asks)).toBeNull();
  });

  it("says so when a run comes to a pause, once", () => {
    const paused = row({ state: "paused", now: "The tests still fail." });
    expect(noticeFor(before, paused)?.title).toBe("A workflow is paused");
    expect(noticeFor(seenOf(paused), paused)).toBeNull();
  });

  it("says nothing about a row it has not seen before, or an archived one", () => {
    const paused = row({ state: "paused" });
    expect(noticeFor(undefined, paused)).toBeNull();
    expect(noticeFor(before, { ...paused, archived: true })).toBeNull();
  });
});
