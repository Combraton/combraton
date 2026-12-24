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
    newestRequest: null,
    now: "",
    updatedAt: "2026-12-24T10:00:00.000Z",
    archived: false,
    chats: [],
    ...change,
  },
});

describe("the rows of the sidebar", () => {
  const ofStep = { stepId: "build", name: "Build it", beganHere: false, endedAt: null };
  const chats = [{ ...ofStep, chatId: "chat-1" }];

  it("do not repeat a chat that is folded under its work", () => {
    const list = [
      { environmentId: laptop, id: "chat-1" },
      { environmentId: laptop, id: "chat-2" },
      { environmentId: server, id: "chat-1" },
    ];
    expect(withoutWorkChats(list, heldChats([placed(laptop, { chats })], null))).toEqual([
      { environmentId: laptop, id: "chat-2" },
      { environmentId: server, id: "chat-1" },
    ]);
  });

  it("leave the person's chat in which the work began, also when the work is archived", () => {
    const mine = { environmentId: laptop, id: "chat-of-mine" };
    const began = [...chats, { ...ofStep, chatId: "chat-of-mine", beganHere: true }];
    for (const archived of [false, true]) {
      const held = heldChats([placed(laptop, { chats: began, archived })], null);
      expect(withoutWorkChats([mine], held)).toEqual([mine]);
    }
  });

  it("do not bring back the chats of archived work", () => {
    const list = [{ environmentId: laptop, id: "chat-1" }];
    expect(
      withoutWorkChats(list, heldChats([placed(laptop, { chats, archived: true })], null)),
    ).toEqual([]);
  });

  it("are the same list as before when there is no work", () => {
    const list = [{ environmentId: laptop, id: "chat-1" }];
    expect(withoutWorkChats(list, heldChats([], null))).toBe(list);
  });

  it("hold the same chats, as the same object, while a run goes on", () => {
    const before = heldChats([placed(laptop, { chats, now: "Codex builds." })], null);
    const after = heldChats([placed(laptop, { chats, now: "Claude reviews." })], before);
    expect(after).toBe(before);
    const more = [...chats, { ...ofStep, stepId: "review", chatId: "chat-9" }];
    expect(heldChats([placed(laptop, { chats: more })], before)).not.toBe(before);
    expect(heldChats([placed(server, { chats })], before)).not.toBe(before);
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
