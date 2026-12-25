import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { progressWords, shownRows, waitingForYou, workOfChat } from "./rows.ts";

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
