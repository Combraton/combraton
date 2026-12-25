import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import type { About } from "@combraton/web";

import { noticeBoard, type OpenedWork, reachOf, type Where, type Words } from "./noticeBoard";
import type { PlacedRow } from "./sidebarRows";

const row = (change: Partial<WorkRow>): PlacedRow =>
  ({
    environmentId: "server-1",
    row: {
      workId: "work-1",
      title: "Retry messages",
      state: "running",
      requests: 0,
      requestIds: [],
      pausedRunIds: [],
      archived: false,
      startedFromChat: null,
      now: "Codex builds.",
      updatedAt: "2026-12-24T10:00:00.000Z",
      chats: [],
      heldChatIds: [],
      ...change,
    },
  }) as PlacedRow;

const onIt = { environmentId: "server-1", workId: "work-1" };
const elsewhere = { environmentId: "server-1", workId: "another" };

// A board whose messages are written down, and a way to say what a row shows next and where the
// person is. The system shows messages only where `system` says so.
function watching(start: Where = { inFront: true, page: {} }, system = true) {
  const shown: (Words & { closed: boolean; by: string })[] = [];
  const many: string[][] = [];
  const opened: OpenedWork[] = [];
  let now = start;
  const show = (by: string) => (_placed: PlacedRow, words: Words) => {
    const message = { ...words, closed: false, by };
    shown.push(message);
    return { close: () => void (message.closed = true) };
  };
  const board = noticeBoard({
    where: () => now,
    system: system ? show("system") : () => null,
    app: show("app"),
    many: (about, rows) => void many.push([about, ...rows.map(({ title }) => title)]),
    sound: () => undefined,
    opened: (work) => void opened.push(work),
    projectName: () => "fernpost",
  });
  const goTo = (next: Where) => {
    now = next;
    board.arrive();
  };
  const see = (change: Partial<WorkRow>) => board.look(row(change));
  return { ...board, see, shown, many, opened, goTo };
}

const asking = { state: "needsYou", requests: 1, requestIds: ["first"] } as const;
const paused = { state: "paused", pausedRunIds: ["run-1"] } as const;

describe("the system messages about a workflow", () => {
  it("say that it needs the person, whichever chat of it asks", () => {
    const { see, shown } = watching();
    see({});
    see(asking);
    see(asking);
    expect(shown.map(({ title, body }) => [title, body])).toEqual([
      ["fernpost: a workflow needs you", ""],
    ]);
  });

  it("come again when one request is answered as the next one arrives", () => {
    const { see, shown } = watching();
    const two = { state: "needsYou", requests: 2 } as const;
    see({});
    see({ ...two, requestIds: ["of-first-path", "of-second-path"] });
    // The new one stands before the one that still waits, as it does with two paths.
    see({ ...two, requestIds: ["another-of-first-path", "of-second-path"] });
    expect(shown.map(({ closed }) => closed)).toEqual([true, false]);
  });

  it("go when the request was answered elsewhere", () => {
    const { see, shown } = watching();
    see({});
    see(asking);
    see({});
    expect(shown.map(({ closed }) => closed)).toEqual([true]);
  });

  it("go when the person opens the page of that work, and stay on any other", () => {
    const { see, shown, goTo } = watching();
    see({ state: "drawing" });
    see({ state: "draft" });
    goTo({ inFront: true, page: elsewhere });
    goTo({ inFront: false, page: onIt });
    expect(shown.map(({ about, closed }) => [about, closed])).toEqual([["drawn", false]]);
    goTo({ inFront: true, page: onIt });
    expect(shown.map(({ closed }) => closed)).toEqual([true]);
  });

  it("are never two for one workflow, and never reuse a tag", () => {
    const { see, shown } = watching();
    see({});
    see(asking);
    see(paused);
    expect(shown.map(({ closed }) => closed)).toEqual([true, false]);
    expect(new Set(shown.map(({ tag }) => tag)).size).toBe(2);
  });
});

describe("news that nobody could be told of while the window was not in front", () => {
  const away: Where = { inFront: false, page: {} };
  const back: Where = { inFront: true, page: elsewhere };
  const done = { state: "done" } as const;
  const works = (count: number) => Array.from({ length: count }, (_, index) => `work-${index}`);

  it("is told by the app when the person is back, and only once", () => {
    const { see, shown, goTo } = watching(away, false);
    see({});
    see(asking);
    expect(shown).toEqual([]);
    goTo(back);
    goTo(back);
    expect(shown.map(({ about, by }) => [about, by])).toEqual([["asks", "app"]]);
  });

  it("is not told again where the system showed it", () => {
    const { see, shown, goTo } = watching(away);
    see({});
    see(done);
    goTo(back);
    expect(shown.map(({ by, closed }) => [by, closed])).toEqual([["system", false]]);
  });

  it("is not told when it is no longer so, or when the page shows that work", () => {
    const { see, shown, goTo } = watching(away, false);
    see({});
    see(asking);
    see({});
    goTo(back);
    goTo(away);
    see(done);
    goTo({ inFront: true, page: onIt });
    goTo(back);
    expect(shown).toEqual([]);
  });

  it("stands as one message for each work up to three, and else as one for all of a kind", () => {
    const three = watching(away, false);
    const five = watching(away, false);
    for (const workId of works(3)) three.see({ workId });
    for (const workId of works(3)) three.see({ workId, ...done });
    for (const workId of works(5)) five.see({ workId });
    for (const workId of works(4)) five.see({ workId, title: workId, ...done });
    five.see({ workId: "work-4", ...asking });
    three.goTo(back);
    five.goTo(back);
    expect(three.shown.map(({ about }) => about)).toEqual(["finished", "finished", "finished"]);
    expect(three.many).toEqual([]);
    expect(five.shown.map(({ about }) => about)).toEqual(["asks"]);
    expect(five.many).toEqual([["finished", ...works(4)]]);
  });
});

describe("a work that was opened in another window", () => {
  const later = { updatedAt: "2026-12-24T11:00:00.000Z" } as const;

  it("is told to the others, also when it changes while the person looks at it", () => {
    const { see, opened, goTo } = watching();
    see({});
    goTo({ inFront: true, page: elsewhere });
    expect(opened).toEqual([]);
    goTo({ inFront: true, page: onIt });
    see({ ...later, state: "done" });
    expect(opened.map(({ updatedAt }) => updatedAt)).toEqual([
      row({}).row.updatedAt,
      later.updatedAt,
    ]);
  });

  it("takes the message here back, and what was kept for later", () => {
    const { see, shown, openedElsewhere } = watching();
    see({});
    see(asking);
    openedElsewhere({ ...onIt, updatedAt: row({}).row.updatedAt });
    expect(shown.map(({ closed }) => closed)).toEqual([true]);
    const kept = watching({ inFront: false, page: {} }, false);
    kept.see({});
    kept.see(asking);
    kept.openedElsewhere({ ...onIt, updatedAt: row({}).row.updatedAt });
    kept.goTo({ inFront: true, page: {} });
    expect(kept.shown).toEqual([]);
  });

  it("says nothing here of what was seen there, also when the row comes later, but all that is newer", () => {
    const { see, shown, openedElsewhere } = watching();
    see({});
    openedElsewhere({ ...onIt, updatedAt: row({}).row.updatedAt });
    see(paused);
    expect(shown).toEqual([]);
    see({ ...later, state: "done" });
    expect(shown.map(({ about }) => about)).toEqual(["finished"]);
  });
});

describe("how a message reaches the person", () => {
  const chats = [
    { chatId: "chat-1", state: "needsYou" },
    { chatId: "chat-2", state: "working" },
  ] as unknown as WorkRow["chats"];
  const placed = row({ chats });
  const reach = (about: About, inFront: boolean, page: Record<string, string> = {}) =>
    reachOf(about, placed, { inFront, page });
  const here = { environmentId: "server-1" };

  it("is a system message while the window is not in front", () => {
    expect(reach("asks", false)).toBe("system");
    expect(reach("finished", false)).toBe("system");
  });

  it("is the app's small message when a step needs the person and they are on another page", () => {
    expect(reach("asks", true)).toBe("app");
    expect(reach("asks", true, { ...here, workId: "another" })).toBe("app");
  });

  it("is the app's small message also on the chat of another step than the one that asks", () => {
    expect(reach("asks", true, { ...here, threadId: "chat-2" })).toBe("app");
  });

  it("is nothing on the page of that work or of the chat that asks", () => {
    expect(reach("asks", true, { ...here, workId: "work-1" })).toBeNull();
    expect(reach("asks", true, { ...here, threadId: "chat-1" })).toBeNull();
  });

  it("is the app's small message on another page when it is drawn, finished or stopped by itself", () => {
    for (const about of ["finished", "paused", "drawn", "notDrawn"] as const) {
      expect(reach(about, true)).toBe("app");
      expect(reach(about, true, { ...here, workId: "another" })).toBe("app");
      expect(reach(about, true, { ...here, threadId: "chat-1" })).toBe("app");
      expect(reach(about, true, { ...here, workId: "work-1" })).toBeNull();
      expect(reach(about, true, { environmentId: "server-2", workId: "work-1" })).toBe("app");
    }
  });
});
