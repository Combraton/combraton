import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { scheduleOn } from "../../examples/schedules.ts";
import { rows } from "../../examples/works.ts";
import { noticeFor, seenOf, stillHolds, wordsForMany, wordsInApp } from "./notices.ts";

const row = (change: Partial<WorkRow> = {}): WorkRow => {
  const [first] = rows;
  if (!first) throw new Error("There is no example row.");
  const running = { ...first, state: "running" as const, requests: 0, requestIds: [] };
  const quiet = { ...running, pausedRunIds: [], archived: false, title: "Retry messages" };
  return { ...quiet, now: "Codex builds.", ...change };
};

const at = (time: string) => `2026-12-24T${time}.000Z`;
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
    const none = row({ ...noChat, state: "couldNotDraw" });
    // The person may have stopped it so early, so it does not say that nobody could.
    expect(about(before, none)?.title).toBe("fernpost: a workflow was not drawn");
    expect(wordsInApp("notDrawn", none).title).toBe("“Retry messages” was not drawn.");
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

  it("tells the end of a run that came while its drawing was made anew, and none twice", () => {
    const during = seenOf(drawn("working"), seenOf(row()));
    expect(noticeFor(during, drawn("done", "done"), null)?.about).toBe("finished");
    const hidden = seenOf(drawn("working", "drawing"), seenOf(row()));
    expect(noticeFor(hidden, drawn("done", "done"), null)?.about).toBe("finished");
    const over = seenOf(drawn("working", "drawing"), seenOf(done));
    expect(noticeFor(over, drawn("done", "done"), null)).toBeNull();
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

  it("says that nobody was there when the schedule started what waits", () => {
    const startedByIt = (
      now: WorkRow,
      state: "started" | "stoppedAtLimit" | "skipped" = "started",
    ) => {
      const dueAt = at("09:00:00");
      const run = { runId: "run-1", number: 1, state: now.state === "paused" ? now.state : asked };
      const line = { dueAt, since: dueAt, count: 1, state, text: "", run };
      return { ...now, schedule: { ...scheduleOn, lastTimes: [line] } };
    };
    const asked = "needsYou" as const;
    const title = (now: WorkRow) => noticeFor(before, now, "fernpost")?.title;
    expect(title(startedByIt(asks))).toBe("fernpost: a scheduled workflow needs you");
    expect(title(startedByIt(paused))).toBe("fernpost: a scheduled workflow is paused");
    // Its first path was ended at the limit, and the new one asks.
    const another = title(startedByIt(asks, "stoppedAtLimit"));
    expect(another).toBe("fernpost: a scheduled workflow needs you");
    // The person started this one, and the schedule waits for it.
    expect(title(startedByIt(asks, "skipped"))).toBe("fernpost: a workflow needs you");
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
    const asked = seenOf(row({ ...waiting, chats: [], updatedAt: at("10:00:00") }), before);
    const ended = { ...done, updatedAt: at("10:10:00") };
    expect(noticeFor(asked, ended, "fernpost")).toBeNull();
    // The row may say for a moment that the run goes on.
    const between = seenOf(row({ updatedAt: at("10:09:59") }), asked);
    expect(noticeFor(between, ended, "fernpost")).toBeNull();
    // Something worked on after the answer, so this end is news.
    const later = { ...done, updatedAt: at("10:11:00") };
    expect(noticeFor(between, later, "fernpost")?.about).toBe("finished");
  });

  it("tells the end of a path that worked on after the answer, whichever path was asked", () => {
    const chat = { stepId: "build", name: "Build", chatId: "chat-1" };
    // The second path is done, and the first asks. Its steps are not in the count of the row.
    const asked = seenOf(row({ ...waiting, stepsDone: 5, updatedAt: at("10:00:00") }), before);
    const working = row({
      stepsDone: 5,
      updatedAt: at("10:01:00"),
      chats: [{ ...chat, state: "working", endedAt: null }],
    });
    const ended = {
      ...done,
      stepsDone: 5,
      updatedAt: at("11:00:00"),
      chats: [{ ...chat, state: "done" as const, endedAt: at("11:00:00") }],
    };
    expect(noticeFor(seenOf(working, asked), ended, null)?.about).toBe("finished");
    // Also when nothing was heard in between, as after a lost connection.
    expect(noticeFor(asked, ended, null)?.about).toBe("finished");
  });

  it("tells the end of a run whose agent asked last, because it went on to work", () => {
    const chat = { stepId: "build", name: "Build", chatId: "chat-1", endedAt: null };
    const asking = row({ ...waiting, chats: [{ ...chat, state: "needsYou" }] });
    const ended = { ...done, updatedAt: asking.updatedAt };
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

  it("says many ends in one, with the names of the newest three", () => {
    const many = ["a", "b", "c", "d", "e"].map((title) => ({ ...done, title }));
    expect(wordsForMany("finished", many)).toEqual({
      title: "5 workflows finished.",
      names: "“e”, “d”, “c” and 2 more",
    });
    expect(wordsForMany("asks", many).title).toBe("5 workflows need you.");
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
