import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { rows } from "../../examples/works.ts";
import { noticeFor, seenOf, stillHolds, wordsInApp } from "./notices.ts";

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

const chatThatDraws = { stepId: null, name: "The drawing", chatId: "chat-1", endedAt: null };
const drawing = row({ state: "drawing", chats: [{ ...chatThatDraws, state: "working" }] });
const drawn = (
  state: WorkRow["chats"][number]["state"],
  work: WorkRow["state"] = "draft",
): WorkRow => row({ state: work, chats: [{ ...chatThatDraws, state }] });

describe("telling how a drawing ended", () => {
  const about = (before: WorkRow, now: WorkRow) => noticeFor(seenOf(before), now, "fernpost");

  it("says once that it is there", () => {
    expect(about(drawing, drawn("done"))).toEqual({
      about: "drawn",
      title: "fernpost: a workflow is drawn",
      body: "",
    });
    expect(about(drawn("done"), drawn("done"))).toBeNull();
    expect(wordsInApp("drawn", drawn("done"))).toEqual({
      title: "“Retry messages” is drawn. Look at it, then run it.",
      button: "Open it",
    });
  });

  it("says that none came out of it, also when the agent never got a chat", () => {
    const failed = drawn("failed", "couldNotDraw");
    expect(about(drawing, failed)).toMatchObject({
      about: "notDrawn",
      title: "fernpost: a workflow could not be drawn",
    });
    const noChat = { chats: [] };
    const before = row({ ...noChat, state: "drawing" });
    expect(about(before, row({ ...noChat, state: "couldNotDraw" }))?.about).toBe("notDrawn");
    expect(wordsInApp("notDrawn", failed)).toEqual({
      title: "“Retry messages” could not be drawn.",
      button: "Open it",
    });
  });

  it("says the same of a change to a drawing that is there already", () => {
    expect(about(drawing, drawn("failed"))?.about).toBe("notDrawn");
    expect(about(drawn("done"), drawing)).toBeNull();
    expect(about(drawing, drawn("done"))?.about).toBe("drawn");
  });

  it("says nothing when the person stopped it, or while a run goes on with the old one", () => {
    expect(about(drawing, drawn("stopped", "couldNotDraw"))).toBeNull();
    expect(about(drawing, drawn("stopped"))).toBeNull();
    const during = drawn("working", "running");
    expect(about(during, drawn("done", "running"))).toBeNull();
  });
});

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

  it("says nothing about an end that the person's own answer brought", () => {
    // A question of the drawing waits: no agent asks in its chat.
    const question = row({ ...waiting, stepsDone: 4, chats: [] });
    const asked = seenOf(question, before);
    const ended = { ...done, stepsDone: 5 };
    expect(noticeFor(asked, ended, "fernpost")).toBeNull();
    // The row may say for a moment that the run goes on.
    const between = seenOf(row({ stepsDone: 5 }), asked);
    expect(noticeFor(between, ended, "fernpost")).toBeNull();
    // More was done after the answer, so this end is news.
    expect(noticeFor(between, { ...done, stepsDone: 7 }, "fernpost")?.about).toBe("finished");
  });

  it("tells the end of a run whose agent asked last, because it went on to work", () => {
    const chat = { stepId: "build", name: "Build", chatId: "chat-1", endedAt: null };
    const asking = row({ ...waiting, stepsDone: 4, chats: [{ ...chat, state: "needsYou" }] });
    const ended = { ...done, stepsDone: 5 };
    expect(noticeFor(seenOf(asking, before), ended, "fernpost")?.about).toBe("finished");
  });

  it("names the work in the app itself, where no stranger reads it", () => {
    expect(wordsInApp("finished", done)).toEqual({
      title: "“Retry messages” finished. The receipt is ready.",
      button: "See the receipt",
    });
    expect(wordsInApp("paused", paused)).toEqual({
      title: "“Retry messages” stopped and waits for you.",
      button: "Open it",
    });
    expect(wordsInApp("asks", { ...asks, title: "a\u202Eb" })).toEqual({
      title: "“a<U+202E>b” needs you.",
      button: "Open it",
    });
  });

  it("takes a notice back once what it said is no longer so", () => {
    expect([stillHolds("drawn", drawn("done")), stillHolds("drawn", row())]).toEqual([true, false]);
    const failed = drawn("failed", "couldNotDraw");
    expect([stillHolds("notDrawn", failed), stillHolds("notDrawn", drawing)]).toEqual([
      true,
      false,
    ]);
    expect([stillHolds("asks", asks), stillHolds("asks", row())]).toEqual([true, false]);
    expect([stillHolds("paused", paused), stillHolds("paused", row())]).toEqual([true, false]);
    expect([stillHolds("finished", done), stillHolds("finished", row())]).toEqual([true, false]);
    expect(stillHolds("asks", { ...asks, archived: true })).toBe(false);
  });
});
