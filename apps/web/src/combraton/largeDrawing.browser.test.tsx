// A drawing that is larger than its place: the line that says what is in sight, the ways to the rest,
// the small picture of all of it. And in every drawing nothing lies on a card.
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample, rememberPanel } from "./liveExample";

const line = page.getByRole("group", { name: "What you see of the drawing" });
const zoom = page.getByRole("group", { name: "Zoom" });
const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
const card = (name: string) => page.getByRole("button", { name: new RegExp(`^${name}\\. `) });
/** Its sentence, without the names and the buttons beside it. */
const said = () => line.element().querySelector("p")!.textContent;
const map = () => document.querySelector<HTMLElement>("[data-small-map]");
const frame = () => map()!.querySelector("[data-frame]")!.getBoundingClientRect();
const boxOf = (element: Element) => element.getBoundingClientRect();
const cards = () => [...document.querySelectorAll("[data-step]")];

/** The ground that is not under the line at the top or the bar. */
function freeGround() {
  const ground = cards()[0]!.closest(".cursor-grab")!;
  const { top, bottom } = boxOf(ground);
  const covers = [...ground.closest("main")!.querySelectorAll("[data-covers]")]
    .map(boxOf)
    .filter((one) => one.bottom > top && one.height > 0);
  const middle = (top + bottom) / 2;
  return {
    top: Math.max(top, ...covers.filter((one) => one.bottom < middle).map((one) => one.bottom)),
    bottom: Math.min(bottom, ...covers.filter((one) => one.top > middle).map((one) => one.top)),
  };
}

const lieOnEachOther = (one: DOMRect, other: DOMRect) =>
  one.left < other.right &&
  other.left < one.right &&
  one.top < other.bottom &&
  other.top < one.bottom;

/** The names of the cards that a part of the page lies on. What is scrolled away has nothing on it. */
const under = (part: Element) => {
  const ground = boxOf(cards()[0]!.closest(".cursor-grab")!);
  const isOverGround = lieOnEachOther(ground, boxOf(part));
  return cards()
    .filter((one) => isOverGround && lieOnEachOther(boxOf(one), boxOf(part)))
    .map((one) => one.getAttribute("data-step"));
};

function lettersTwiceAsLarge() {
  document.documentElement.style.fontSize = "200%";
  return { [Symbol.dispose]: () => document.documentElement.style.removeProperty("font-size") };
}

describe("the line over a run that does not fit", () => {
  it("says which steps are in sight, and its numbers are true", async () => {
    await using _screen = await liveExample("large-run").show();
    await expect.element(line).toBeVisible();
    await aMoment();
    const { top, bottom } = freeGround();
    const middles = cards().map((one) => (boxOf(one).top + boxOf(one).bottom) / 2);
    const [above, below] = [
      middles.filter((at) => at < top).length,
      middles.filter((at) => at > bottom).length,
    ];
    expect(above).toBeGreaterThan(0);
    expect(said()).toBe(`You see steps ${above + 1} to ${12 - below} of 12`);
    await expect.element(line.getByRole("button", { name: `${above} above` })).toBeVisible();
    await expect.element(line.getByRole("button", { name: `${below} below` })).toBeVisible();
  });

  it("counts the cards where both paths are in sight, and the steps of one path alone", async () => {
    {
      await using _screen = await liveExample("paths-both-work").show({ paths: "both" }, 860, 620);
      await expect.element(line).toBeVisible();
      await expect.poll(said).toMatch(/^You see \d of 10 cards$/);
    }
    await using _screen = await liveExample("paths-both-work").show({ paths: "one" }, 860, 620);
    await expect.element(line).toBeVisible();
    await expect.poll(said).toMatch(/^You see .* of 7( steps)?$/);
  });

  it("stands in the place of the goal, and covers nothing more of the drawing", async () => {
    await using _screen = await liveExample("large-run").show();
    await expect.element(line).toBeVisible();
    const goal = page.getByText("The shop takes payments through the new service", {
      exact: false,
    });
    await expect.element(goal).not.toBeVisible();
    await button("Fit").click();
    await expect.element(line).not.toBeInTheDocument();
    await expect.element(goal).toBeVisible();
  });

  it("leads step by step to the first and to the last", async () => {
    await using _screen = await liveExample("large-run").show();
    await line.getByRole("button", { name: / below$/ }).click();
    await expect.poll(said).toMatch(/ to 12 of 12$/);
    await line.getByRole("button", { name: / above$/ }).click();
    await line.getByRole("button", { name: / above$/ }).click();
    await expect.poll(said).toMatch(/^You see steps 1 to /);
    await expect.element(line.getByRole("button", { name: / above$/ })).not.toBeInTheDocument();
    // The button that was pressed is gone, and the keyboard is still here.
    expect(document.activeElement).not.toBe(document.body);
  });

  it("names who is at work where there is room, and leads there", async () => {
    using _panel = rememberPanel("hidden");
    await using _screen = await liveExample("large-run").show();
    await line.getByRole("button", { name: / below$/ }).click();
    await expect
      .element(line.getByRole("button", { name: "Move the card payments" }))
      .toBeVisible();
    await line.getByRole("button", { name: "Move the transfers" }).click();
    await expect.poll(() => isInSight("Move the transfers")).toBe(true);
  });
});

const isInSight = (name: string) => {
  const { top, bottom } = freeGround();
  const at = boxOf(card(name).element());
  return at.top >= top && at.bottom <= bottom;
};

describe("“Show who is at work” in the bar", () => {
  const show = button("Show who is at work");

  it("brings every working card into sight", async () => {
    await using _screen = await liveExample("large-twenty").show();
    await line.getByRole("button", { name: / below$/ }).click();
    await line.getByRole("button", { name: / below$/ }).click();
    await expect.poll(() => isInSight("Move the transfers")).toBe(false);
    await show.click();
    await expect.poll(() => isInSight("Move the transfers")).toBe(true);
    expect(isInSight("Move the card payments")).toBe(true);
  });

  it("is only there while somebody works and a part is out of sight", async () => {
    const { show: open, change } = liveExample("large-run");
    await using _screen = await open();
    await expect.element(show).toBeVisible();
    change((run) => ({
      ...run,
      steps: run.steps.map((one) => (one.state === "working" ? { ...one, state: "done" } : one)),
    }));
    await expect.element(show).not.toBeInTheDocument();
    await expect.element(line).toBeVisible();
  });

  it("is not there for a drawing that fits", async () => {
    await using _screen = await liveExample("running").show();
    await expect.element(button("Stop")).toBeVisible();
    await aMoment();
    expect(line.elements()).toHaveLength(0);
    expect(show.elements()).toHaveLength(0);
    expect(map()).toBeNull();
  });
});

describe("the small picture of the whole drawing", () => {
  it("has a bar for each step, and its frame goes where the drawing is moved", async () => {
    using _panel = rememberPanel("hidden");
    await using _screen = await liveExample("large-run").show();
    await expect.poll(map).not.toBeNull();
    expect(map()!.querySelectorAll("span:not([data-frame])")).toHaveLength(12);
    const before = frame().top;
    await line.getByRole("button", { name: / below$/ }).click();
    await expect.poll(() => frame().top).toBeGreaterThan(before);
    expect(frame().bottom).toBeLessThanOrEqual(boxOf(map()!).bottom);
  });

  it("is not there where it would lie on a card", async () => {
    await using _screen = await liveExample("large-run").show({}, 520);
    await expect.element(line).toBeVisible();
    await aMoment();
    expect(map()).toBeNull();
  });
});

describe("a draft that does not fit", () => {
  it("keeps the rules, and says below them what is in sight", async () => {
    await using _screen = await liveExample("twelve-steps").show();
    await expect.element(line).toBeVisible();
    await expect.poll(said).toMatch(/^You see steps 1 to \d+ of 12$/);
    await expect.element(button("18 rules passed")).toBeVisible();
    await line.getByRole("button", { name: / below$/ }).click();
    await expect.poll(said).toMatch(/ to 1\d of 12$/);
  });

  it("stands still in a window of any height, although it takes room itself", async () => {
    let comesAndGoes = 0;
    const heights = Array.from({ length: 12 }, (_, at) => 400 + 20 * at);
    const isThere = new Set<boolean>();
    for (const height of heights) {
      await using _screen = await liveExample("twelve-steps").show({}, 1152, height);
      await aMoment();
      const changes = new MutationObserver(() => {
        comesAndGoes += 1;
      });
      changes.observe(document.querySelector("[data-large-line]")!, { childList: true });
      isThere.add(line.query() !== null);
      await aMoment();
      changes.disconnect();
    }
    expect(comesAndGoes).toBe(0);
    // Both kinds of windows were among them.
    expect(isThere.size).toBe(2);
  });
});

describe("nothing lies on a card", () => {
  // The first steps of the draft with twelve.
  async function draftOf(count: number, width: number) {
    // With a call of its own, because the page keeps a changed drawing for each of them.
    const { show, changeWork } = liveExample("twelve-steps", ({ changeWorkflow }) => ({
      changeWorkflow: (input) => changeWorkflow(input),
    }));
    changeWork((work) => {
      const steps = work.workflow!.steps.slice(0, count);
      return { ...work, workflow: { ...work.workflow!, steps } };
    });
    const screen = await show({}, width);
    await expect.poll(() => cards().length).toBe(count);
    await aMoment();
    return screen;
  }

  const floating = () => [zoom.element(), ...(map() ? [map()!] : [])];

  it.each([1, 7, 10, 12])("with %i steps, in a wide and in a narrow page", async (count) => {
    for (const width of [1440, 1152, 900, 640, 390]) {
      await using _screen = await draftOf(count, width);
      expect([width, floating().flatMap(under)]).toEqual([width, []]);
    }
  });

  it.each([1, 7, 12])("with %i steps and letters twice as large", async (count) => {
    using _letters = lettersTwiceAsLarge();
    for (const width of [1440, 900]) {
      await using _screen = await draftOf(count, width);
      expect([width, floating().flatMap(under)]).toEqual([width, []]);
    }
  });

  // Long commands, four checks side by side, long names, a run, and as many steps as there can be.
  const names = ["edit-commands", "edit-four", "edit-long", "large-run", "edit", "twenty-steps"];
  it.each(names)("in the example %s, from a wide window to a phone", async (name) => {
    for (const width of [1440, 1152, 900, 640, 360]) {
      await using _screen = await liveExample(name).show({}, width);
      await expect.element(zoom).toBeInTheDocument();
      await aMoment();
      expect([width, floating().flatMap(under)]).toEqual([width, []]);
    }
  });

  it("with a step open beside a drawing that is wider than its place", async () => {
    await using _screen = await liveExample("edit-four").show({ stepId: "build" });
    await expect.element(zoom).toBeVisible();
    await aMoment();
    expect(floating().flatMap(under)).toEqual([]);
    await zoom.getByRole("button", { name: "Fit" }).click();
    await userEvent.keyboard("{Escape}");
    await aMoment();
    expect(floating().flatMap(under)).toEqual([]);
  });
});
