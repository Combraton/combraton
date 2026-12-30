// A page that nobody touches comes to rest. The line over a large drawing takes room itself, so it once
// came and went on every frame: with it all cards were in sight, and without it one of them was not.
import type { WorkPlace } from "@combraton/web";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

type Size = readonly [width: number, height: number];

const line = page.getByRole("group", { name: "What you see of the drawing" });
const isThere = () => line.query() !== null;
const range = (first: number, last: number, step: number) =>
  Array.from({ length: Math.floor((last - first) / step) + 1 }, (_, at) => first + at * step);

// The clocks of a run go on also while the page rests.
const isClock = ({ target }: MutationRecord) =>
  target instanceof Text && /\d+ ?(h|min|s)\b/.test(target.data);

/** The example in a window whose size a test changes. */
async function openExample(name: string, place?: Partial<WorkPlace>) {
  const screen = await liveExample(name).show(place);
  const main = document.querySelector("main")!;
  const box = main.closest<HTMLElement>(".text-foreground[style]")!;
  let changes = 0;
  /** Each coming and going of the line, also between two sizes. */
  const comings: boolean[] = [];
  const watch = new MutationObserver((list) => {
    changes += list.filter((one) => !isClock(one)).length;
    if (comings.at(-1) !== isThere()) comings.push(isThere());
  });
  watch.observe(main, { subtree: true, childList: true, characterData: true, attributes: true });
  const sinceLastAsked = () => {
    const all = changes;
    changes = 0;
    return all;
  };
  return {
    comings,
    /** Changes the size, and waits for a tenth of a second without a change. One that jumps has none. */
    restsAt: async ([width, height]: Size) => {
      await page.viewport(width, height);
      box.style.width = `${width}px`;
      box.style.height = `${height}px`;
      // The new size is a change too, so that the first question never finds the page at rest.
      changes = 1;
      const message = `Changes at ${width} x ${height}`;
      await expect.poll(sinceLastAsked, { message, interval: 100, timeout: 3000 }).toBe(0);
    },
    [Symbol.asyncDispose]: async () => {
      watch.disconnect();
      await screen[Symbol.asyncDispose]();
    },
  };
}

const examples = ["draft", "running", "done"];

describe("a page that nobody touches", () => {
  const known: readonly Size[] = [
    ...[440, 482].flatMap((width) => range(564, 592, 4).map((height): Size => [width, height])),
    ...[712, 720, 732].map((height): Size => [900, height]),
    [640, 736],
  ];

  it.each(examples)("comes to rest where the line once came and went: %s", async (name) => {
    await using screen = await openExample(name);
    for (const size of known) await screen.restsAt(size);
  });

  it.each([...examples, "large-run"])("comes to rest at any size: %s", async (name) => {
    await using screen = await openExample(name);
    for (const width of [390, 560, 760, 1200]) {
      for (const height of range(460, 860, 100)) await screen.restsAt([width, height]);
    }
  });
});

describe("a window that slowly becomes lower and higher again", () => {
  // Not lower than 576: on a very low ground the line gives its room to the drawing.
  it.each([
    ["draft", 900],
    ["running", 482],
    ["done", 482],
  ])("brings the line once, and takes it away once: %s", async (name, width) => {
    await using screen = await openExample(name);
    await screen.restsAt([width, 864]);
    screen.comings.splice(0, screen.comings.length, isThere());
    const heights = range(576, 864, 24);
    for (const height of [...heights.toReversed(), ...heights]) {
      await screen.restsAt([width, height]);
    }
    expect(screen.comings).toEqual([false, true, false]);
  });
});

describe("the names of who is at work, in the line of a run", () => {
  const boxOf = (element: Element) => element.getBoundingClientRect();

  /** What stands wrong in the line at this size, and how many names it has. */
  function lookAt(width: number) {
    const bar = line.query()?.closest(".border-b");
    const buttons = [...(bar?.querySelectorAll("button") ?? [])];
    const onEachOther = buttons.flatMap((one, at) => {
      const { left, right, top, bottom } = boxOf(one);
      return buttons
        .slice(at + 1)
        .filter((other) => {
          const box = boxOf(other);
          return box.left < right && left < box.right && box.top < bottom && top < box.bottom;
        })
        .map((other) => `${width}: ${one.textContent} on ${other.textContent}`);
    });
    const names = buttons.filter(
      (one) => one.classList.contains("truncate") && boxOf(one).width > 0,
    );
    const cut = names
      .filter((one) => boxOf(one).width < Math.min(72, one.scrollWidth))
      .map((one) => `${width}: ${one.textContent} has ${boxOf(one).width}`);
    return { wrong: [...onEachOther, ...cut], names: names.length };
  }

  it.each([
    ["paths-both-work", "both"],
    ["paths-both-work", undefined],
    ["running", undefined],
    ["large-run", undefined],
  ] as const)("lie on nothing, and are never cut to a few letters: %s, %s", async (name, paths) => {
    await using screen = await openExample(name, paths && { paths });
    const wrong: string[] = [];
    const named: number[] = [];
    for (const width of [...range(760, 940, 20), 1200, 1300, 1400, 1600]) {
      await screen.restsAt([width, 620]);
      const now = lookAt(width);
      wrong.push(...now.wrong);
      if (now.names > 0) named.push(width);
    }
    expect(wrong).toEqual([]);
    expect(named).toContain(1600);
  });
});
