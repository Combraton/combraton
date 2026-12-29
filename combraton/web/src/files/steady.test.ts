import { describe, expect, it } from "vite-plus/test";

import { isSameOrder, steady } from "./steady.ts";

const files = (...paths: string[]) => paths.map((path) => ({ path }));
const nothing: ReadonlySet<string> = new Set();
const paths = (list: readonly { readonly path: string }[]) => list.map(({ path }) => path);

describe("the order of the changed files", () => {
  it("is that of the server while nobody reads", () => {
    const next = files("c", "a");
    expect(steady(files("a", "b"), next, { isRead: false, open: new Set(["b"]) })).toBe(next);
  });

  it("stays while somebody reads, with new ones at the end", () => {
    const shown = steady(files("a", "b", "c"), files("d", "c", "a"), {
      isRead: true,
      open: nothing,
    });
    expect(paths(shown)).toEqual(["a", "c", "d"]);
  });

  it("keeps an open file that is not changed any more", () => {
    const shown = steady(files("a", "b"), files("a"), { isRead: true, open: new Set(["b"]) });
    expect(paths(shown)).toEqual(["a", "b"]);
  });

  it("knows a file again that got another name", () => {
    const moved = [{ path: "new" }, { path: "b2", movedFrom: "b" }, { path: "a" }];
    const shown = steady(files("a", "b"), moved, { isRead: true, open: nothing });
    expect(paths(shown)).toEqual(["a", "b2", "new"]);
    expect(isSameOrder(shown, moved)).toBe(false);
    expect(isSameOrder(files("a", "b"), [{ path: "a" }, { path: "c", movedFrom: "b" }])).toBe(true);
  });
});
