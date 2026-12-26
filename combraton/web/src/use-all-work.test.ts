import type { WorkRow } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import type { Calls } from "./calls.ts";
import { allWorkStore, notHereYet } from "./use-all-work.ts";

function server() {
  const pages: ((rows: readonly WorkRow[]) => void)[] = [];
  const calls = {
    watchAllWork: (_input, onUpdate) => {
      pages.push((rows) => onUpdate({ type: "whole", rows }));
      return () => undefined;
    },
  } satisfies Partial<Calls>;
  return { calls: calls as Partial<Calls> as Calls, pages };
}

describe("the rows of all work", () => {
  it("are there at once for a page that opens while another one looks", () => {
    const { calls, pages } = server();
    allWorkStore(calls).subscribe(() => undefined);
    expect(allWorkStore(calls).read().state).toBe(notHereYet);
    const rows: readonly WorkRow[] = [];
    pages[0]?.(rows);
    allWorkStore(calls).subscribe(() => undefined);
    expect(allWorkStore(calls).read().state).toBe(rows);
    expect(pages).toHaveLength(1);
  });

  it("are not those of another server", () => {
    const one = server();
    allWorkStore(one.calls).subscribe(() => undefined);
    one.pages[0]?.([]);
    expect(allWorkStore(server().calls).read().state).toBe(notHereYet);
  });
});
