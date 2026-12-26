import { EnvironmentId, ProjectId, ThreadId } from "@combraton-base/contracts";
import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { makeThreadFixture, type ThreadFixtureOverrides } from "../test-fixtures";
import {
  calmWork,
  chatWaits,
  foundWork,
  projectRows,
  projectsOf,
  type SideRow,
  waitingRows,
} from "./projectRows";
import type { PlacedRow } from "./sidebarRows";

const laptop = EnvironmentId.make("laptop");
const server = EnvironmentId.make("server");
const nothing = { chat: null, work: null };
const day = (date: number) => `2026-12-${String(date).padStart(2, "0")}T10:00:00.000Z`;

const chat = (id: string, date: number, change: ThreadFixtureOverrides = {}) =>
  makeThreadFixture({
    id: ThreadId.make(id),
    environmentId: laptop,
    projectId: ProjectId.make("shop"),
    latestUserMessageAt: day(date),
    ...change,
  });

const work = (workId: string, date: number, change: Partial<WorkRow> = {}): PlacedRow => ({
  environmentId: laptop,
  row: {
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
    updatedAt: day(date),
    archived: false,
    startedFromChat: null,
    chats: [],
    heldChatIds: [],
    ...change,
  },
});

const names = (rows: readonly SideRow[]) =>
  rows.map((row) => (row.kind === "chat" ? row.chat.id : row.work.row.workId));

describe("waitingRows", () => {
  const asks = { hasPendingApprovals: true };

  it("puts chats and work that need the person together, the newest on top", () => {
    const chats = [chat("calm", 9), chat("asks-old", 3, asks), chat("asks-new", 7, asks)];
    const placed = [work("runs", 9), work("asks", 5, { requests: 2 })];
    expect(names(waitingRows(chats, placed, nothing))).toEqual(["asks-new", "asks", "asks-old"]);
  });

  it("counts a question, a permission and a plan to look at", () => {
    expect(chatWaits(chat("asks", 1, { hasPendingUserInput: true }))).toBe(true);
    expect(chatWaits(chat("asks", 1, asks))).toBe(true);
    expect(chatWaits(chat("calm", 1))).toBe(false);
  });
});

describe("calmWork", () => {
  it("shows only the chosen projects, and tells two servers apart", () => {
    const here = work("here", 1);
    const there = { ...work("there", 1), environmentId: server };
    expect(calmWork([here, there], new Set(["server:shop"]), nothing)).toEqual([there]);
    expect(calmWork([here, there], null, nothing)).toHaveLength(2);
  });

  it("leaves out what is archived and what stands under `Waiting for you`", () => {
    const rows = [work("gone", 1, { archived: true }), work("asks", 1, { requests: 1 })];
    expect(calmWork(rows, null, nothing)).toEqual([]);
  });

  it("keeps what is on screen, also outside of the chosen projects", () => {
    const rows = [work("open", 1), work("other", 1), work("asks", 1, { requests: 1 })];
    const shown = (id: string) =>
      calmWork(rows, new Set(["server:shop"]), { chat: null, work: `laptop:${id}` });
    expect(shown("open")).toEqual([rows[0]]);
    expect(shown("asks")).toEqual([]);
  });
});

describe("projectRows", () => {
  const list = {
    chats: [chat("old", 2), chat("new", 8)],
    work: [work("middle", 5), { ...work("newest", 9), environmentId: server }],
    open: nothing,
    closed: false,
    showsEarlier: false,
  };

  it("mixes chats and work of all servers, the newest on top", () => {
    const { shown, hidden } = projectRows(list);
    expect(names(shown)).toEqual(["newest", "new", "middle", "old"]);
    expect(hidden).toEqual([]);
  });

  it("shows only the open row of a closed project, and hides the rest", () => {
    const open = { ...nothing, work: "laptop:middle" };
    const { shown, hidden, earlier } = projectRows({ ...list, closed: true, open });
    expect(names(shown)).toEqual(["middle"]);
    expect(hidden).toHaveLength(3);
    expect(earlier).toEqual([]);
  });

  it("folds old finished rows until the person asks for them", () => {
    const chats = [1, 2, 3, 4, 5].map((date) => chat(`chat-${date}`, date));
    const placed = [work("done", 9, { state: "done" }), work("runs", 1)];
    const folded = projectRows({ ...list, chats, work: placed });
    expect(names(folded.shown)).toEqual(["done", "chat-5", "chat-4", "chat-3", "chat-2", "runs"]);
    expect(names(folded.hidden)).toEqual(["chat-1"]);
    const all = projectRows({ ...list, chats, work: placed, showsEarlier: true });
    expect(names(all.shown).at(-1)).toBe("chat-1");
    expect(all.hidden).toEqual([]);
  });

  it("keeps a workflow in view while one of its agents' chats is on screen", () => {
    const step = { stepId: "build", name: "Build it", chatId: "step", endedAt: null };
    const chats = [{ ...step, state: "done" as const }];
    const holds = work("holds", 1, { state: "done", chats });
    const open = { ...nothing, chat: "laptop:step" };
    const { shown } = projectRows({ ...list, chats: [], work: [holds], closed: true, open });
    expect(names(shown)).toEqual(["holds"]);
  });
});

describe("projectsOf", () => {
  it("names the project of a chat and of a piece of work", () => {
    const rows = waitingRows(
      [chat("asks", 1, { hasPendingApprovals: true })],
      [work("waits", 2, { requests: 1, projectId: "bakery" })],
      nothing,
    );
    expect(projectsOf(rows)).toEqual(new Set(["laptop:shop", "laptop:bakery"]));
  });
});

describe("foundWork", () => {
  const found = (query: string, placed: readonly PlacedRow[]) =>
    foundWork(placed, query, () => "The shop").map(({ row }) => row.workId);

  it("looks in names and projects, and leaves out what is archived", () => {
    const placed = [
      work("old", 1),
      work("new", 9, { title: "Print two stamps" }),
      work("gone", 8, { archived: true }),
    ];
    expect(found("RETRY", placed)).toEqual(["old"]);
    expect(found("the shop", placed)).toEqual(["new", "old"]);
    expect(found("  ", placed)).toEqual([]);
  });

  it("stops at ten, so that found chats stay in reach", () => {
    const placed = Array.from({ length: 12 }, (_, index) => work(`w${index}`, index + 1));
    expect(found("retry", placed)).toHaveLength(10);
    expect(found("retry", placed)[0]).toBe("w11");
  });
});
