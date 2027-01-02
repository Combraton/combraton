import { notAllChecked } from "@combraton/drawing";
import type { ProjectWork, WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { type ProjectChat, projectCards } from "./project-cards.ts";

const row = (workId: string, change: Partial<WorkRow> = {}): WorkRow => ({
  workId,
  projectId: "one",
  title: `Work ${workId}`,
  state: "done",
  stepsDone: 1,
  steps: 3,
  requests: 0,
  requestIds: [],
  pausedRunIds: [],
  now: "",
  updatedAt: "2026-12-24T10:00:00.000Z",
  archived: false,
  startedFromChat: null,
  chats: [],
  heldChatIds: [],
  ...change,
});
const work = (workId: string, change: Partial<ProjectWork> = {}): ProjectWork => ({
  workId,
  goal: `Goal of ${workId}`,
  workflow: null,
  runs: [],
  merged: false,
  changesFiles: true,
  checks: change.proved?.length ?? 0,
  proved: [],
  result: null,
  given: [],
  ...change,
});
const at = (hour: number) => `2026-12-24T${hour}:00:00.000Z`;
const chat = (chatId: string, change: Partial<ProjectChat> = {}): ProjectChat => ({
  chatId,
  title: `Chat ${chatId}`,
  state: "done",
  at: at(11),
  ...change,
});
const wordOf = (one: WorkRow, more?: ProjectWork) => {
  const { now, earlier } = projectCards("one", [one], more ? [more] : null, []);
  const [card] = [...now, ...earlier];
  return card && [card.look.word, card.look.tone];
};

describe("projectCards", () => {
  it("puts what ended under Earlier, the newest first, and all else under Now", () => {
    const rows = [
      row("old", { updatedAt: at(10) }),
      row("ended", { state: "ended", updatedAt: at(12) }),
      row("draft", { state: "draft", updatedAt: at(15) }),
      row("drawing", { state: "drawing", updatedAt: at(16) }),
      row("asks", { state: "needsYou", requests: 1, updatedAt: at(13) }),
      row("away", { archived: true }),
      row("elsewhere", { projectId: "two" }),
    ];
    const chats = [chat("rests"), chat("works", { state: "working", at: at(14) })];
    const { now, earlier } = projectCards("one", rows, null, chats);
    expect(now.map(({ id }) => id)).toEqual(["asks", "drawing", "draft", "works"]);
    expect(earlier.map(({ id }) => id)).toEqual(["ended", "rests", "old"]);
  });

  it("does not call a chat finished in which nothing was asked", () => {
    const { now, earlier } = projectCards("one", [], null, [chat("empty", { state: "waiting" })]);
    expect(now.map(({ look }) => look)).toEqual([{ word: "Not started", tone: "quiet" }]);
    expect(earlier).toEqual([]);
  });

  it("says how finished work stands, and that tests passed only when they did", () => {
    const tests = [{ name: "Notification tests", command: "npm run notify" }];
    const lint = [{ name: "Style", command: "npm run lint" }];
    expect(wordOf(row("a"))).toEqual(["Finished", "quiet"]);
    expect(wordOf(row("a"), work("a"))).toEqual(["Finished, not merged", "quiet"]);
    expect(wordOf(row("a"), work("a", { changesFiles: false }))).toEqual(["Finished", "quiet"]);
    expect(wordOf(row("a"), work("a", { merged: true }))).toEqual(["Merged, not checked", "quiet"]);
    expect(wordOf(row("a"), work("a", { merged: true, proved: tests }))).toEqual([
      "Merged · tests passed",
      "proved",
    ]);
    expect(wordOf(row("a"), work("a", { merged: true, proved: lint }))).toEqual([
      "Merged · check passed",
      "proved",
    ]);
    expect(wordOf(row("a"), work("a", { proved: [...lint, ...lint] }))).toEqual([
      "Finished, not merged · checks passed",
      "proved",
    ]);
  });

  it("is green only when every check counts as passed", () => {
    const tests = [{ name: "Login tests", command: "npm test" }];
    const said = (change: Partial<ProjectWork>) => wordOf(row("a"), work("a", change));
    expect(said({ checks: 2, proved: tests })).toEqual([
      "Finished, not merged · 1 of 2 checks passed",
      "quiet",
    ]);
    expect(said({ merged: true, checks: 2, proved: tests })).toEqual([
      "Merged · 1 of 2 checks passed",
      "quiet",
    ]);
    expect(said({ merged: true, checks: 1 })).toEqual(["Merged · no check passed", "quiet"]);
    expect(said({ checks: 2 })).toEqual(["Finished, not merged · no check passed", "quiet"]);
    expect(said({ checks: 0 })).toEqual(["Finished, not merged", "quiet"]);
  });

  it("is not green when something was not checked, and says so", () => {
    const tests = [{ name: "Login tests", command: "npm test" }];
    const open = row("a", { now: `Finished. ${notAllChecked} “Login tests” passed.` });
    const word = "not everything was checked";
    expect(wordOf(open, work("a", { proved: tests }))).toEqual([
      `Finished, not merged · ${word}`,
      "quiet",
    ]);
    expect(wordOf(open, work("a", { merged: true, proved: tests }))).toEqual([
      `Merged · ${word}`,
      "quiet",
    ]);
    expect(wordOf(open, work("a", { changesFiles: false }))).toEqual([
      `Finished · ${word}`,
      "quiet",
    ]);
    // It was merged before its end, so the rest of it never happened.
    const cut = row("a", { state: "ended" });
    expect(wordOf(cut, work("a", { merged: true, proved: tests }))).toEqual([
      "Merged · tests passed",
      "quiet",
    ]);
  });

  it("says what goes on in the words of the sidebar", () => {
    expect(wordOf(row("a", { state: "needsYou", requests: 1 }))).toEqual([
      "1 thing needs you",
      "needsYou",
    ]);
    expect(wordOf(row("a", { state: "needsYou", requests: 2 }))?.[0]).toBe("2 things need you");
    expect(wordOf(row("a", { state: "running" }))).toEqual(["Working, 1 of 3 steps", "working"]);
    expect(wordOf(row("a", { state: "paused" }))).toEqual(["Paused, 1 of 3 steps", "needsYou"]);
    expect(wordOf(row("a", { state: "draft" }))).toEqual(["Draft, not run yet", "quiet"]);
    expect(wordOf(row("a", { state: "couldNotDraw" }))).toEqual(["Could not be drawn", "failed"]);
    expect(wordOf(row("a", { state: "ended" }))).toEqual(["Ended", "quiet"]);
  });

  it("counts a merge that is kept although the rest of the run was given up", () => {
    expect(wordOf(row("a", { state: "ended" }), work("a", { merged: true }))?.[0]).toBe(
      "Merged, not checked",
    );
  });

  it("draws a chat as one card that nobody checked", () => {
    const { earlier } = projectCards("one", [], [], [chat("rests")]);
    expect(earlier[0]).toMatchObject({
      kind: "chat",
      look: { word: "Finished, not checked", tone: "quiet" },
      drawing: { steps: [{ kind: "agent", after: [], tone: null }], loops: [] },
      result: null,
      goal: null,
    });
  });

  it("keeps the line of the result and the notes from the one call", () => {
    const given = [
      { workId: "b", memoryId: "m", kind: "finding", isPersons: false, text: "Late" },
    ] as const;
    const works = [work("a", { result: "Fixed a race", given })];
    const { earlier } = projectCards("one", [row("a")], works, []);
    expect(earlier[0]).toMatchObject({ result: "Fixed a race", goal: "Goal of a", given });
  });
});
