// The line over a large drawing stands where a card is out of sight, and only there. A card counts by its
// middle. This looks at the page as it opens, at sizes where the line was missing or had nothing to say.
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";

const line = page.getByRole("group", { name: "What you see of the drawing" });
const boxOf = (element: Element) => element.getBoundingClientRect();
const cards = () => [...document.querySelectorAll("[data-step]")];

/** The names of the cards whose middle a person does not see. */
function outOfSight(): readonly (string | null)[] {
  const ground = cards()[0]!.closest(".cursor-grab")!;
  const { left, right, top, bottom } = boxOf(ground);
  const covers = [...ground.closest("main")!.querySelectorAll("[data-covers]")]
    .map(boxOf)
    .filter((one) => one.height > 0 && one.bottom > top);
  const half = (top + bottom) / 2;
  const from = Math.max(top, ...covers.map((one) => one.bottom).filter((at) => at < half));
  const to = Math.min(bottom, ...covers.map((one) => one.top).filter((at) => at > half));
  return cards()
    .filter((one) => {
      const box = boxOf(one);
      const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
      return x < left || x > right || y < from || y > to;
    })
    .map((one) => one.getAttribute("data-step"));
}

async function opened(name: string, width: number, height: number) {
  const screen = await liveExample(name).show({}, width, height);
  await expect.poll(() => cards().length).toBeGreaterThan(0);
  await aMoment();
  return screen;
}

describe("the line over a drawing that nobody has moved", () => {
  it.each([
    [360, 840],
    [375, 812],
  ])("says that a card at work is out at the right, on a phone of %i x %i", async (...size) => {
    await using _screen = await opened("running", ...size);
    expect(outOfSight()).toEqual(["errors"]);
    await expect.element(line.getByRole("button", { name: "1 at the right" })).toBeVisible();
    await expect.element(line.getByText("6 of 7 steps")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Show who is at work" })).toBeVisible();
    // The way there leads to it, and the line stays under the hand.
    await line.getByRole("button", { name: "1 at the right" }).click();
    await expect.poll(outOfSight).not.toContain("errors");
    await expect.element(line).toBeVisible();
  });

  it.each([
    [417, 806],
    [811, 691],
  ])("does not stand there where every card is in sight, at %i x %i", async (...size) => {
    await using _screen = await opened("running", ...size);
    expect(outOfSight()).toEqual([]);
    expect(line.elements()).toHaveLength(0);
  });

  // So long, because it opens the page in 32 windows and waits until each stands still.
  const slow = { timeout: 60_000 };
  const names = ["running", "draft", "done"];
  it.each(names)("never forgets a card, at any size: %s", slow, async (name) => {
    const wrong: string[] = [];
    for (const width of [340, 360, 390, 430, 520, 700, 820, 1000]) {
      // Not lower: on a very low ground the line gives its room to the drawing.
      for (const height of [700, 760, 820, 880]) {
        await using _screen = await opened(name, width, height);
        const hidden = outOfSight();
        const isThere = line.query() !== null;
        if (hidden.length > 0 && !isThere) wrong.push(`${width} x ${height}: ${hidden.join(", ")}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

it("stands in one row with the switch of two paths and the zoom buttons, beside the panel", async () => {
  const place = { paths: "both", whole: "plan" } as const;
  for (const width of [1090, 1140, 1200]) {
    await using _screen = await liveExample("paths-both-work").show(place, width, 700);
    await expect.element(line).toBeVisible();
    await aMoment();
    const middles = [
      page.getByRole("group", { name: "Which path this drawing shows" }),
      page.getByRole("button", { name: "Read the goal" }),
      page.getByRole("group", { name: "Zoom" }),
    ].map((one) => (boxOf(one.element()).top + boxOf(one.element()).bottom) / 2);
    expect(Math.max(...middles) - Math.min(...middles), `${width} px`).toBeLessThan(2);
  }
});
