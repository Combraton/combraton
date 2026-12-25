// What a small window hides of the strip and the bar: a command that will run is never hidden without
// a word, and where there is more to scroll one can see it.
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

const windows = [
  { width: 1184, height: 760 },
  { width: 700, height: 420 },
  { width: 360, height: 800 },
];
const command = "npm test && cp -R reports ../elsewhere";
const code = () =>
  [...document.querySelectorAll<HTMLElement>("li code")].find((one) => one.textContent === command);

// How much of an element nothing cuts off, from 0 to 1.
async function seen(one: Element): Promise<number> {
  const entry = await new Promise<IntersectionObserverEntry | undefined>((resolve) => {
    const sight = new IntersectionObserver(([first]) => {
      sight.disconnect();
      resolve(first);
    });
    sight.observe(one);
  });
  return entry?.intersectionRatio ?? 0;
}

// The drawing asks which command proves the work. The answer is not on any card.
async function withLongCommand(width: number, height: number) {
  const { watchWork } = callsOf("edit-blanks");
  const example = liveExample("edit-blanks", () => ({ watchWork }));
  const screen = await example.show({}, width, height);
  const [first, second] = [page.getByRole("textbox").nth(1), page.getByRole("textbox").nth(2)];
  await first.fill("Add the owl");
  await second.fill(command);
  await expect.poll(code).toBeDefined();
  return screen;
}

const toRead = page.getByRole("button", { name: "1 command to read" });
const run = page.getByRole("button", { name: "Run", exact: true });

describe("a command that will run", () => {
  it.each(windows)("is seen whole or named beside Run at $width x $height", async (size) => {
    await using _screen = await withLongCommand(size.width, size.height);
    await expect.element(run).toBeEnabled();
    const line = code()!;
    line.scrollIntoView({ block: "end" });
    // Away from it: to the top of everything that scrolls.
    for (let up = line.parentElement; up; up = up.parentElement) up.scrollTop = 0;
    const isWhole = async () => (await seen(line)) > 0.98;
    await expect.poll(async () => (await isWhole()) !== toRead.elements().length > 0).toBe(true);
    if (!(await isWhole())) {
      await toRead.click();
      await expect.poll(isWhole).toBe(true);
      expect(document.activeElement).toBe(line);
      await expect.element(toRead).not.toBeInTheDocument();
    }
    await expect.element(run).toBeEnabled();
  });

  it("stands right under the first line, before the answers", async () => {
    await using _screen = await withLongCommand(1184, 760);
    const [answer] = page.getByRole("textbox").all().slice(1);
    const [above, below] = [code()!, answer!.element()];
    expect(above.compareDocumentPosition(below)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    for (let up = above.parentElement; up; up = up.parentElement) up.scrollTop = 0;
    await expect.poll(() => seen(above)).toBeGreaterThan(0.98);
  });
});

// The soft edges that stand there now, by where they are.
const edges = (side: "above" | "below") =>
  document.querySelectorAll(`[data-covers] [data-more="${side}"]`).length;

describe("where there is more to scroll", () => {
  it("shows a soft edge at the side where it goes on", async () => {
    await using _screen = await liveExample("edit-four").show({}, 360, 500);
    // It comes a moment later, and the bar has more to scroll with it.
    await expect.element(page.getByRole("button", { name: /to read$/ })).toBeInTheDocument();
    await expect.poll(() => edges("below")).toBeGreaterThan(0);
    for (const one of document.querySelectorAll("[data-covers] *")) one.scrollTop = 0;
    await expect.poll(() => edges("above")).toBe(0);
    for (const one of document.querySelectorAll("[data-covers] *")) one.scrollTop = 99_999;
    await expect.poll(() => edges("above")).toBeGreaterThan(0);
    await expect.poll(() => edges("below")).toBe(0);
  });

  it("shows none where everything fits", async () => {
    await using _screen = await liveExample("running").show();
    await expect.element(page.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
    await expect.poll(() => edges("above") + edges("below")).toBe(0);
  });
});
