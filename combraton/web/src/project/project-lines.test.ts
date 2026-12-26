import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import type { ProjectChat } from "./project-cards.ts";
import { needsWords, type OneProject, projectLines } from "./project-lines.ts";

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
const chat = (chatId: string, change: Partial<ProjectChat> = {}): ProjectChat => ({
  chatId,
  title: `Chat ${chatId}`,
  state: "done",
  at: "2026-12-24T09:00:00.000Z",
  ...change,
});
const project = (name: string, change: Partial<OneProject> = {}): OneProject => ({
  key: name,
  name,
  folder: `~/code/${name}`,
  computer: null,
  connected: true,
  rows: [],
  chats: [],
  ...change,
});
const working = {
  stepId: "build",
  name: "Build",
  chatId: "c-1",
  state: "working",
  endedAt: null,
} as const;

describe("projectLines", () => {
  it("puts what needs the person first, then where agents work, then the newest", () => {
    const lines = projectLines([
      project("empty"),
      project("old", { rows: [row("a")] }),
      project("new", { chats: [chat("b", { at: "2026-12-24T12:00:00.000Z" })] }),
      project("works", { rows: [row("c", { state: "running", chats: [working] })] }),
      project("asks", { rows: [row("d", { state: "needsYou", requests: 1, now: "Which one?" })] }),
    ]);
    expect(lines.map(({ name }) => name)).toEqual(["asks", "works", "new", "old", "empty"]);
  });

  it("counts what waits in work and chats, and says what asks first", () => {
    const [line] = projectLines([
      project("one", {
        rows: [
          row("new", {
            state: "needsYou",
            requests: 2,
            now: "2 things wait for you.",
            updatedAt: "2026-12-24T12:00:00.000Z",
          }),
          row("old", { state: "needsYou", requests: 1, now: "Which\nwording?" }),
          row("away", { archived: true, requests: 5 }),
        ],
        chats: [chat("asks", { state: "needsYou", at: "2026-12-24T11:00:00.000Z" })],
      }),
    ]);
    expect(line).toMatchObject({ needs: 4, ask: "Which wording?" });
  });

  it("counts a run that paused by itself, and not one that the person stopped", () => {
    const paused = { state: "paused", now: "The check failed." } as const;
    const lines = projectLines([
      project("alone", { rows: [row("a", { ...paused, pausedRunIds: ["run-1"] })] }),
      project("stopped", { rows: [row("a", paused)] }),
    ]);
    expect(lines.map(({ needs, ask }) => [needs, ask])).toEqual([
      [1, "The check failed."],
      [0, null],
    ]);
  });

  it("names the chat that asks, and counts agents at work once each", () => {
    const [line] = projectLines([
      project("one", {
        rows: [
          row("a", {
            state: "running",
            chats: [working, { ...working, chatId: "c-2" }, { ...working, state: "done" }],
          }),
        ],
        chats: [
          chat("asks", { state: "needsYou", at: "2026-12-24T08:00:00.000Z" }),
          chat("works", { state: "working", at: "2026-12-24T13:00:00.000Z" }),
        ],
      }),
    ]);
    expect(line).toMatchObject({
      needs: 1,
      ask: "Chat asks",
      working: 3,
      latest: { kind: "chat", id: "works", title: "Chat works" },
      at: "2026-12-24T13:00:00.000Z",
    });
  });

  it("says nothing of agents where the computer is not connected", () => {
    const rows = [row("a", { state: "running", chats: [working] })];
    const [first, second] = projectLines([
      project("away", { connected: false, rows, computer: "Studio" }),
      project("here", { rows, computer: "Laptop" }),
    ]);
    expect(first).toMatchObject({ name: "here", working: 1, computer: "Laptop" });
    expect(second).toMatchObject({ name: "away", working: null, computer: "Studio" });
  });
});

describe("needsWords", () => {
  it("says how much waits in all projects", () => {
    const lines = (...counts: readonly number[]) =>
      counts.map((needs) => ({ needs, connected: true }));
    expect(needsWords([], [])).toBe("Nothing needs you right now.");
    expect(needsWords(lines(1, 0), [])).toBe("1 thing needs you");
    expect(needsWords(lines(1, 2), ["Laptop"])).toBe("3 things need you");
  });

  it("does not say that nothing waits on a computer that it cannot ask", () => {
    const unsure = "Nothing needs you, as far as the app knows.";
    expect(needsWords([], ["Laptop"])).toBe(unsure);
    expect(needsWords([{ needs: 0, connected: false }], [])).toBe(unsure);
  });
});
