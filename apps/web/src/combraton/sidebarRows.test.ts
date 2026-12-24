import { EnvironmentId } from "@combraton-base/contracts";
import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { heldChats, type PlacedRow, placedWork, withoutWorkChats } from "./sidebarRows";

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
    const after = heldChats([placed(laptop, { heldChatIds, now: "Claude reviews." })], before);
    expect(after).toBe(before);
    const more = [...heldChatIds, "chat-9"];
    expect(heldChats([placed(laptop, { heldChatIds: more })], before)).not.toBe(before);
    expect(heldChats([placed(server, { heldChatIds })], before)).not.toBe(before);
  });

  it("show only the chosen projects, and tell two servers apart", () => {
    const here = placed(laptop, { workId: "here" });
    const there = placed(server, { workId: "there" });
    expect(placedWork([here, there], new Set(["server:shop"]), null).recent).toEqual([there]);
    expect(placedWork([here, there], null, null).recent).toHaveLength(2);
  });

  it("have what changed last on top, whatever server it is on", () => {
    const old = placed(laptop, { workId: "old", updatedAt: "2026-12-23T10:00:00.000Z" });
    const fresh = placed(server, { workId: "fresh" });
    expect(placedWork([old, fresh], null, null).recent).toEqual([fresh, old]);
  });

  it("fold earlier finished work away, but never work that waits or is on screen", () => {
    const done = (day: number) =>
      placed(laptop, {
        workId: `done-${day}`,
        state: "done",
        updatedAt: `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`,
      });
    const waiting = placed(laptop, {
      workId: "waiting",
      state: "paused",
      updatedAt: "2026-11-01T10:00:00.000Z",
    });
    const rows = [...[1, 2, 3, 4, 5, 6, 7].map(done), waiting];
    const ids = (list: readonly PlacedRow[]) => list.map(({ row }) => row.workId);
    const { recent, earlier } = placedWork(rows, null, "done-1");
    expect(ids(earlier)).toEqual(["done-2"]);
    expect(ids(recent)).toContain("waiting");
    expect(ids(recent)).toContain("done-1");
  });
});
