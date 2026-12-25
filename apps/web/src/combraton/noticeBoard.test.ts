import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import type { About } from "@combraton/web";

import { noticeBoard, reachOf, type Words } from "./noticeBoard";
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
      chats: [],
      heldChatIds: [],
      ...change,
    },
  }) as PlacedRow;

// A board whose messages are written down, and a way to say what a row shows next.
function watching() {
  const shown: (Words & { closed: boolean })[] = [];
  const { look, arrive } = noticeBoard(
    (_placed, words) => {
      const message = { ...words, closed: false };
      shown.push(message);
      return { close: () => void (message.closed = true) };
    },
    () => "fernpost",
  );
  const see = (change: Partial<WorkRow>) => look(row(change));
  return { see, shown, arrive };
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
    const { see, shown, arrive } = watching();
    const page = { environmentId: "server-1", workId: "work-1" };
    see({ state: "drawing" });
    see({ state: "draft" });
    arrive({ inFront: true, page: { ...page, workId: "another" } });
    arrive({ inFront: false, page });
    expect(shown.map(({ about, closed }) => [about, closed])).toEqual([["drawn", false]]);
    arrive({ inFront: true, page });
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
