import type { WorkRow, WorkState } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { chatInWork } from "./chat-in-work.ts";

const chatId = "chat-1";
const card = { stepId: "chat", name: "Fix it", chatId, state: "done", endedAt: null } as const;

/** Work that began with the chat, some minutes past ten. */
const row = (workId: string, state: WorkState, change: Partial<WorkRow> = {}): WorkRow => ({
  workId,
  projectId: "shop",
  title: "Fix it",
  state,
  stepsDone: 0,
  steps: 2,
  requests: 0,
  requestIds: [],
  pausedRunIds: [],
  now: "",
  updatedAt: "2026-12-25T10:00:00.000Z",
  archived: false,
  startedFromChat: chatId,
  chats: [card],
  heldChatIds: [],
  ...change,
});
const later = { updatedAt: "2026-12-25T10:05:00.000Z" };
const nothing = { step: null, begun: null, lastWorkId: null, ranAt: null };

describe("where a chat stands among all work", () => {
  it("is nowhere for a chat that no work knows, and when its draft was archived", () => {
    expect(chatInWork([row("other", "draft", { startedFromChat: "chat-2", chats: [] })], chatId))
      .toEqual(nothing); // prettier-ignore
    expect(chatInWork([row("draft", "draft", { archived: true })], chatId)).toEqual(nothing);
  });

  it("is its draft first, also one that has no card for the chat any more", () => {
    const rows = [row("goes on", "running", later), row("draft", "draft", { chats: [] })];
    expect(chatInWork(rows, chatId).begun).toEqual({ workId: "draft", isDraft: true });
  });

  it.each(["running", "needsYou", "paused", "drawing"] as const)(
    "is work that began with it and is still going: %s",
    (state) => {
      const rows = [row("work", state), row("over", "done", later)];
      expect(chatInWork(rows, chatId)).toMatchObject({
        step: null,
        begun: { workId: "work", isDraft: false },
        lastWorkId: "over",
      });
    },
  );

  it.each(["done", "ended"] as const)(
    "is a normal chat again when that work is %s, with the way to the newest",
    (state) => {
      const rows = [row("first", state), row("newest", state, later)];
      expect(chatInWork(rows, chatId)).toEqual({
        ...nothing,
        lastWorkId: "newest",
        ranAt: later.updatedAt,
      });
    },
  );

  it("forgets no run that is in the archive, but does not lead there", () => {
    const rows = [row("gone", "done", { archived: true })];
    expect(chatInWork(rows, chatId)).toEqual({ ...nothing, ranAt: rows[0]?.updatedAt });
  });

  it("is the chat of a step in work that began elsewhere, also in an earlier round and archived", () => {
    const elsewhere = { startedFromChat: null, archived: true };
    const now = row("work", "running", { ...elsewhere, heldChatIds: [chatId] });
    expect(chatInWork([row("draft", "draft"), now], chatId).step).toEqual({
      workId: "work",
      stepId: "chat",
    });
    expect(chatInWork([{ ...now, chats: [] }], chatId).step).toEqual({
      workId: "work",
      stepId: null,
    });
  });
});
