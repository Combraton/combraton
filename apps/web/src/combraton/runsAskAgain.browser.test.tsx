// The list of all runs asks again by itself while nobody can tell where the files of the newest run are.
import type { RunInList } from "@combraton/drawing/views";
import { fiveRuns } from "@combraton/web/examples/older-runs.ts";
import { expect, it, vi } from "vite-plus/test";

import { fakeTimers } from "../../test/render";
import { liveExample } from "./liveExample";
import { list, listed, row } from "./runsExample";

// The newest run has ended and is not merged.
const known = fiveRuns.slice(2);
const [newest, ...older] = known;
const open: readonly RunInList[] = [
  { ...newest!, paths: newest!.paths.map((path) => ({ ...path, changes: "unknown" as const })) },
  ...older,
];

const nobodyKnows = list.getByText(/Nobody can tell whether it has changes/);

/** Looks again and again, and a second goes by on the page before each look. */
const inSeconds = (look: () => void) =>
  vi.waitFor(
    () => {
      vi.advanceTimersByTime(1000);
      look();
    },
    { interval: 20, timeout: 10_000 },
  );

/** So many seconds go by one after the other, and the page can draw in between. */
async function goBy(seconds: number) {
  let gone = 0;
  await inSeconds(() => expect((gone += 1)).toBeGreaterThanOrEqual(seconds));
}

/** The page with this list, on a clock that only the test moves. */
async function shown(answer: () => Promise<readonly RunInList[]>) {
  const time = fakeTimers();
  let asks = 0;
  const listRuns = async () => {
    asks += 1;
    return { runs: await answer() };
  };
  const live = liveExample("runs", () => ({ listRuns }));
  const screen = await live.show(listed);
  await expect.element(row(3)).toBeVisible();
  // The tab asks once more when it opens, so the count begins when it stands still.
  let before = 0;
  await vi.waitFor(() => {
    const last = before;
    before = asks;
    expect(asks).toBe(last);
  });
  return {
    live,
    /** How often the page asked since it was there. */
    since: () => asks - before,
    close: () => screen[Symbol.asyncDispose](),
    [Symbol.asyncDispose]: async () => {
      time[Symbol.dispose]();
      await screen[Symbol.asyncDispose]();
    },
  };
}

it("asks again after five seconds, and no more once the server can tell", async () => {
  let runs = open;
  await using page = await shown(async () => runs);
  // Without waiting: each try of `expect.element` moves the clock on.
  expect(nobodyKnows.elements()).toHaveLength(1);
  vi.advanceTimersByTime(4000);
  expect(page.since()).toBe(0);
  runs = known;
  await inSeconds(() => expect(page.since()).toBe(1));
  await expect.element(nobodyKnows).not.toBeInTheDocument();
  await goBy(20);
  expect(page.since()).toBe(1);
});

it("gives up after six times, until there is news", async () => {
  await using page = await shown(async () => open);
  await inSeconds(() => expect(page.since()).toBe(6));
  await goBy(20);
  expect(page.since()).toBe(6);
  page.live.change((run) => ({ ...run, state: "paused" }));
  // Once at once, because of the news, and then again by itself.
  await vi.waitFor(() => expect(page.since()).toBe(7));
  await inSeconds(() => expect(page.since()).toBe(8));
});

it("waits for a slow answer before it asks again", async () => {
  let isSlow = false;
  let arrives = () => {};
  const answer = async () => {
    if (isSlow) await new Promise<void>((done) => (arrives = done));
    return isSlow ? known : open;
  };
  await using page = await shown(answer);
  isSlow = true;
  await inSeconds(() => expect(page.since()).toBe(1));
  await goBy(20);
  expect(page.since()).toBe(1);
  expect(nobodyKnows.elements()).toHaveLength(1);
  arrives();
  await expect.element(nobodyKnows).not.toBeInTheDocument();
});

it("leaves no timer behind when the page closes", async () => {
  await using page = await shown(async () => open);
  await page.close();
  expect(vi.getTimerCount()).toBe(0);
});
