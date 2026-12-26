// The app's small messages, one at a time.
import { describe, expect, it } from "@effect/vitest";

import type { Where } from "./noticeBoard";
import { asking, elsewhere, paused, watching } from "./noticeBoardExample";

describe("the app's small messages", () => {
  const back: Where = { inFront: true, page: elsewhere };
  const start = (count: number) => {
    const board = watching(back);
    for (let index = 0; index < count; index += 1) board.see({ workId: `work-${index}` });
    const up = () => board.shown.filter(({ closed }) => !closed).map(({ title }) => title);
    return { ...board, up };
  };
  const done = (index: number) =>
    ({ workId: `work-${index}`, title: `Work ${index}`, state: "done" }) as const;

  it("are up one at a time, and the next comes when the one before has gone", () => {
    const { see, shown, itGoes } = start(2);
    see(done(0));
    see(done(1));
    expect(shown.length).toBe(1);
    itGoes();
    expect(shown.map(({ tag, closed }) => [tag.split(":")[1], closed])).toEqual([
      ["work-0", true],
      ["work-1", false],
    ]);
    itGoes();
    expect(shown.length).toBe(2);
  });

  it("begin with what needs the person, and then go from the oldest on", () => {
    const { see, shown, itGoes } = start(4);
    for (const index of [0, 1, 2]) see(done(index));
    see({ workId: "work-3", ...paused });
    itGoes();
    itGoes();
    itGoes();
    expect(shown.map(({ tag }) => tag.split(":")[1])).toEqual([
      "work-0",
      "work-3",
      "work-1",
      "work-2",
    ]);
  });

  it("go by the time of the news, also when it all comes at once and in another order", () => {
    const { see, shown, itGoes } = start(3);
    see({ ...done(0), updatedAt: "2026-12-24T11:00:00.000Z" });
    see({ ...done(1), updatedAt: "2026-12-24T10:50:00.000Z" });
    see({ ...done(2), updatedAt: "2026-12-24T10:40:00.000Z" });
    itGoes();
    itGoes();
    expect(shown.map(({ tag }) => tag.split(":")[1])).toEqual(["work-0", "work-2", "work-1"]);
  });

  it("never come when they hold no longer, or when the person has opened that work", () => {
    const { see, shown, itGoes, goTo } = start(3);
    see(done(0));
    see({ workId: "work-1", ...asking });
    see(done(2));
    see({ workId: "work-1" });
    goTo({ inFront: true, page: { environmentId: "server-1", workId: "work-2" } });
    goTo(back);
    itGoes();
    expect(shown.length).toBe(1);
  });

  it("make room at once when the one that is up holds no longer", () => {
    const { see, shown } = start(2);
    see({ workId: "work-0", ...asking });
    see(done(1));
    expect(shown.length).toBe(1);
    see({ workId: "work-0" });
    expect(shown.map(({ about, closed }) => [about, closed])).toEqual([
      ["asks", true],
      ["finished", false],
    ]);
  });

  it("become one of each kind also while the window is in front, and stay together", () => {
    const { see, shown, many, itGoes } = start(6);
    for (const index of [0, 1, 2, 3]) see(done(index));
    see({ workId: "work-4", ...asking });
    itGoes();
    itGoes();
    itGoes();
    expect(shown.map(({ about }) => about)).toEqual(["finished", "asks"]);
    expect(many).toEqual([["finished", "Work 1", "Work 2", "Work 3"]]);
  });

  it("wait while another window is in front", () => {
    const { see, shown, itGoes, goTo } = start(2);
    see(done(0));
    see(done(1));
    goTo({ inFront: false, page: {} });
    itGoes();
    expect(shown.length).toBe(1);
    goTo(back);
    expect(shown.length).toBe(2);
  });

  it("come again after the page of an error, which takes the one that is up away", () => {
    const { see, shown, crash, tryAgain, itGoes } = start(3);
    const names = () => shown.map(({ tag }) => tag.split(":")[1]);
    see(done(0));
    crash();
    see(done(1));
    expect(names()).toEqual(["work-0"]);
    expect(shown.map(({ closed }) => closed)).toEqual([true]);
    // What it said does not hold any more when the page is back.
    see({ workId: "work-2", ...paused });
    see({ workId: "work-2" });
    tryAgain();
    expect(names()).toEqual(["work-0", "work-0"]);
    itGoes();
    itGoes();
    expect(names()).toEqual(["work-0", "work-0", "work-1"]);
  });

  it("are told to the other windows when they have been up", () => {
    const { see, opened, itGoes } = start(1);
    see(done(0));
    expect(opened).toEqual([]);
    itGoes();
    expect(opened.map(({ workId }) => workId)).toEqual(["work-0"]);
  });
});
