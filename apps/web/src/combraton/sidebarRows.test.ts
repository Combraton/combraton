import { EnvironmentId } from "@combraton-base/contracts";
import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { heldChats, type PlacedRow, withoutWorkChats } from "./sidebarRows";

const laptop = EnvironmentId.make("laptop");
const server = EnvironmentId.make("server");

const placed = (environmentId: EnvironmentId, change: Partial<WorkRow>): PlacedRow => ({
  environmentId,
  row: {
    workId: "work",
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
    startedFromChat: null,
    chats: [],
    heldChatIds: [],
    ...change,
  },
});

describe("the rows of the sidebar", () => {
  const heldChatIds = ["chat-1"];

  it("do not repeat a chat that work holds", () => {
    const list = [
      { environmentId: laptop, id: "chat-1" },
      { environmentId: laptop, id: "chat-2" },
      { environmentId: server, id: "chat-1" },
    ];
    expect(withoutWorkChats(list, heldChats([placed(laptop, { heldChatIds })], null))).toEqual([
      { environmentId: laptop, id: "chat-2" },
      { environmentId: server, id: "chat-1" },
    ]);
  });

  it("go by all that the work ever started, not by the rows folded under it", () => {
    // An earlier round's chat has no folded row, and the person's own chat has one.
    const mine = { environmentId: laptop, id: "chat-of-mine" };
    const earlier = { environmentId: laptop, id: "chat-of-round-1" };
    const step = { stepId: "build", name: "Build it", state: "working" as const, endedAt: null };
    const folded = { ...step, chatId: mine.id };
    const row = { chats: [folded], heldChatIds: [earlier.id] };
    const held = heldChats([placed(laptop, row)], null);
    expect(withoutWorkChats([mine, earlier], held)).toEqual([mine]);
  });

  it("do not bring back the chats of archived work", () => {
    const list = [{ environmentId: laptop, id: "chat-1" }];
    const archived = placed(laptop, { heldChatIds, archived: true });
    expect(withoutWorkChats(list, heldChats([archived], null))).toEqual([]);
  });

  it("are the same list as before when there is no work", () => {
    const list = [{ environmentId: laptop, id: "chat-1" }];
    expect(withoutWorkChats(list, heldChats([], null))).toBe(list);
  });

  it("hold the same chats, as the same object, while a run goes on", () => {
    const before = heldChats([placed(laptop, { heldChatIds, now: "Codex builds." })], null);
    const after = heldChats([placed(laptop, { heldChatIds, now: "Claude Code reviews." })], before);
    expect(after).toBe(before);
    const more = [...heldChatIds, "chat-9"];
    expect(heldChats([placed(laptop, { heldChatIds: more })], before)).not.toBe(before);
    expect(heldChats([placed(server, { heldChatIds })], before)).not.toBe(before);
  });
});
