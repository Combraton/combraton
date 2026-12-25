import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import {
  progressWords,
  rowLook,
  shownRows,
  splitRows,
  waitingForYou,
  waitsForPerson,
  workOfChat,
  draftOfChat,
} from "./rows.ts";

const row = (workId: string, change: Partial<WorkRow> = {}): WorkRow => ({
  workId,
  projectId: "shop",
  title: "Retry failed pickup messages",
  state: "running",
  stepsDone: 3,
  steps: 5,
  requests: 0,
  requestIds: [],
  pausedRunIds: [],
  now: "",
  updatedAt: "2026-12-24T10:00:00.000Z",
  archived: false,
  chats: [],
  heldChatIds: [],
  ...change,
});

describe("shownRows", () => {
  it("leaves out archived work and puts what changed last on top", () => {
    const rows = [
      row("old", { updatedAt: "2026-12-23T10:00:00.000Z" }),
      row("archived", { archived: true }),
      row("new"),
    ];
    expect(shownRows(rows).map(({ workId }) => workId)).toEqual(["new", "old"]);
  });
});

describe("waitingForYou", () => {
  it("counts every open request and names the work that has waited longest", () => {
    const rows = [
      row("new", { requests: 2 }),
      row("old", { requests: 1, updatedAt: "2026-12-23T10:00:00.000Z" }),
      row("calm"),
    ];
    expect(waitingForYou(rows)).toMatchObject({ count: 3, first: { workId: "old" } });
  });

  it("is nothing when no work asks", () => {
    expect(waitingForYou([row("calm"), row("gone", { requests: 1, archived: true })])).toBeNull();
  });
});

describe("workOfChat", () => {
  const chat = { stepId: "build", name: "Build it", chatId: "chat-1" };
  const rows = [row("work", { chats: [{ ...chat, state: "working", endedAt: null }] })];

  it("finds the step a chat belongs to", () => {
    expect(workOfChat(rows, "chat-1")).toMatchObject({ workId: "work", stepId: "build" });
  });

  it("finds nothing for a normal chat", () => {
    expect(workOfChat(rows, "chat-2")).toBeNull();
  });
});

describe("draftOfChat", () => {
  const chat = { stepId: "chat", name: "Fix it", chatId: "chat-1", endedAt: null } as const;
  const draft = row("draft", { state: "draft", chats: [{ ...chat, state: "waiting" }] });

  it("finds the drawing that did not run yet", () => {
    expect(draftOfChat([row("other"), draft], "chat-1")).toBe("draft");
    expect(draftOfChat([draft], "chat-2")).toBeNull();
  });

  it("finds none that ran, was archived, or has no card for the chat any more", () => {
    const taken = { ...draft, chats: [{ ...chat, stepId: null, state: "waiting" as const }] };
    const others = [{ ...draft, state: "done" as const }, { ...draft, archived: true }, taken];
    expect(draftOfChat(others, "chat-1")).toBeNull();
  });
});

describe("progressWords", () => {
  it("counts the finished steps once a drawing runs", () => {
    expect(progressWords(row("work"))).toBe("3 of 5 steps");
    expect(progressWords(row("work", { steps: 1, stepsDone: 0 }))).toBe("0 of 1 step");
  });

  it("does not say that a draft has finished nothing", () => {
    expect(progressWords(row("work", { state: "draft", stepsDone: 0 }))).toBe("5 steps");
  });

  it("says nothing while there is no drawing", () => {
    expect(progressWords(row("work", { state: "drawing", steps: 0, stepsDone: 0 }))).toBeNull();
  });
});

describe("rowLook", () => {
  it("counts the open questions when there is more than one", () => {
    expect(rowLook(row("one", { state: "needsYou", requests: 1 })).word).toBe("Needs you");
    expect(rowLook(row("three", { state: "needsYou", requests: 3 })).word).toBe("Needs you (3)");
    expect(rowLook(row("runs")).word).toBe("Working");
  });
});

describe("waitsForPerson", () => {
  it("is for a question, and for a run that stopped on its own", () => {
    expect(waitsForPerson(row("asks", { requests: 1 }))).toBe(true);
    expect(waitsForPerson(row("stopped", { state: "paused", pausedRunIds: ["run"] }))).toBe(true);
  });

  it("is not for a run that the person paused, nor for archived work", () => {
    expect(waitsForPerson(row("mine", { state: "paused" }))).toBe(false);
    expect(waitsForPerson(row("gone", { requests: 1, archived: true }))).toBe(false);
  });
});

describe("splitRows", () => {
  const listed = (day: number, change: { finished?: boolean; open?: boolean } = {}) => ({
    day,
    at: `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`,
    finished: true,
    open: false,
    ...change,
  });
  const days = (rows: readonly { readonly day: number }[]) => rows.map(({ day }) => day);

  it("keeps the newest finished rows and folds the older ones away", () => {
    const { recent, earlier } = splitRows([1, 2, 3, 4, 5, 6, 7].map((day) => listed(day)));
    expect(days(recent)).toEqual([7, 6, 5, 4, 3]);
    expect(days(earlier)).toEqual([2, 1]);
  });

  it("never folds away what goes on or what is on screen", () => {
    const newer = [4, 5, 6, 7, 8].map((day) => listed(day));
    const rows = [listed(1, { finished: false }), listed(2, { open: true }), listed(3), ...newer];
    const { recent, earlier } = splitRows(rows);
    expect(days(recent)).toEqual([8, 7, 6, 5, 4, 2, 1]);
    expect(days(earlier)).toEqual([3]);
  });
});
