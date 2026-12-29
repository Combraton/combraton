import { describe, expect, it } from "vite-plus/test";

import { orderOf, type Placed, steady } from "./steady.ts";

const files = (...paths: string[]): Placed[] => paths.map((path) => ({ path }));
const begun = (...paths: string[]) => ({ shown: files(...paths), cameLast: [] });
const reading = { isRead: true, open: new Set<string>() };
const paths = (list: readonly Placed[]) => list.map(({ path }) => path);

describe("the order of the changed files", () => {
  it("is that of the server while nobody reads", () => {
    const next = files("c", "a");
    const now = steady(begun("a", "b"), next, { isRead: false, open: new Set(["b"]) });
    expect(now.shown).toBe(next);
  });

  it("stays while somebody reads, with new ones at the end", () => {
    const next = files("d", "c", "a");
    const now = steady(begun("a", "b", "c"), next, reading);
    expect(paths(now.shown)).toEqual(["a", "c", "d"]);
    expect(orderOf(now, next)).toBe("newCameLast");
    // It is still last with the next news, and no longer once nobody reads.
    expect(orderOf(steady(now, next, reading), next)).toBe("newCameLast");
    expect(orderOf(steady(now, next, { ...reading, isRead: false }), next)).toBe("newestFirst");
  });

  it("keeps an open file that is not changed any more, and has no other order by that", () => {
    const next = files("a", "c");
    const now = steady(begun("a", "b", "c"), next, { isRead: true, open: new Set(["b"]) });
    expect(paths(now.shown)).toEqual(["a", "b", "c"]);
    expect(orderOf(now, next)).toBe("newestFirst");
  });

  it("speaks of no new file when old ones only changed again", () => {
    const next = files("b", "a");
    expect(orderOf(steady(begun("a", "b"), next, reading), next)).toBe("olderFirst");
  });

  it("knows a file again that got another name", () => {
    const moved = [{ path: "new" }, { path: "b2", movedFrom: "b" }, { path: "a" }];
    const now = steady(begun("a", "b"), moved, reading);
    expect(paths(now.shown)).toEqual(["a", "b2", "new"]);
    const other = [{ path: "a" }, { path: "c", movedFrom: "b" }];
    expect(orderOf(begun("a", "b"), other)).toBe("newestFirst");
  });
});
