import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { noticeBoard, type Words } from "./noticeBoard";
import type { PlacedRow } from "./sidebarRows";

const row = (change: Partial<WorkRow>): PlacedRow =>
  ({
    environmentId: "server-1",
    row: {
      workId: "work-1",
      title: "Retry messages",
      state: "running",
      requests: 0,
      archived: false,
      now: "Codex builds.",
      chats: [],
      ...change,
    },
  }) as PlacedRow;

// A board whose messages are written down, and a way to say what a row shows next.
function watching() {
  const shown: (Words & { closed: boolean })[] = [];
  const look = noticeBoard((_placed, words) => {
    const message = { ...words, closed: false };
    shown.push(message);
    return { close: () => void (message.closed = true) };
  });
  const see = (change: Partial<WorkRow>) => look(row(change));
  return { see, shown };
}

const asking = { state: "needsYou", requests: 1 } as const;
const paused = { state: "paused", now: "The tests still fail." } as const;

describe("the system messages about a workflow", () => {
  it("say that it needs the person, whichever chat of it asks", () => {
    const { see, shown } = watching();
    see({});
    see(asking);
    see(asking);
    expect(shown.map(({ title, body }) => [title, body])).toEqual([
      ["A workflow needs you", "Retry messages"],
    ]);
  });

  it("go when the request was answered elsewhere", () => {
    const { see, shown } = watching();
    see({});
    see(asking);
    see({});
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
