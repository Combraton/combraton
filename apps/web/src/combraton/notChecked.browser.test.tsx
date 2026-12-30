// What nobody checked stays in sight however long one line is, and no list says less than there is.
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";

const box = page.getByRole("region", { name: "Not checked" });
const list = box.getByRole("list", { name: "Not checked" });
const points = list.getByRole("listitem");
const textOf = (one: { element: () => Element }) => one.element().textContent ?? "";

const long = "I did not look at the old messages. ".repeat(50).trim();
const notes = [long, "I did not try it on a phone", "I did not ask what a parcel costs"];

/** An example whose agents wrote only these notes, on a server that no other test used. */
function noted(name: string, own: readonly string[] = notes) {
  const live = liveExample(name, ({ runResult }) => ({
    runResult: async (input) => ({ ...(await runResult(input)), open: [], files: [] }),
  }));
  live.change((run) => ({
    ...run,
    steps: run.steps.map(({ notChecked: _, ...step }) =>
      step.stepId === "build" ? { ...step, notChecked: own } : step,
    ),
  }));
  return live;
}

/** How many lines do not even begin in the box, as a person sees it. */
function belowTheBox(): number {
  const { bottom } = list.element().getBoundingClientRect();
  return points.elements().filter((one) => one.getBoundingClientRect().top > bottom - 12).length;
}

/** Other letters on the whole page, until the test ends. */
function lettersLike(what: "fontSize" | "letterSpacing", value: string) {
  const { style } = document.documentElement;
  style[what] = value;
  return { [Symbol.dispose]: () => void (style[what] = "") };
}

describe("a very long line of what nobody checked", () => {
  it.each(["drawing", "receipt"] as const)(
    "leaves the others in sight on the %s, and says how many there are",
    async (at) => {
      await using _screen = await noted("result").show({ page: at });
      await expect.element(box.getByText("3 things were not checked")).toBeVisible();
      await expect.poll(() => textOf(points.first())).toContain("I did not look at the old");
      // Three lines of the long one, and the way to the rest of it.
      expect(points.first().element().getBoundingClientRect().height).toBeLessThan(120);
      await expect.element(points.nth(1)).toBeInViewport({ ratio: 1 });
      expect(box.getByRole("button", { name: "Read all" }).elements()).toHaveLength(1);
      await expect.element(page.getByRole("button", { name: /^Merge into/ })).toBeInViewport();
    },
  );

  it.each([900, 760])(
    "stays at the lower edge of a window %i high, also when wider letters break the buttons",
    async (height) => {
      using _letters = lettersLike("letterSpacing", "0.04em");
      await using _screen = await noted("result").show({ page: "receipt" }, 1152, height);
      const merge = page.getByRole("button", { name: /^Merge into/ });
      const last = page.getByRole("button", { name: "Branch from a step" });
      await expect.element(points.nth(1)).toBeInTheDocument();
      const topOf = (one: { element: () => Element }) => one.element().getBoundingClientRect().top;
      expect(topOf(last)).toBeGreaterThan(topOf(merge) + 20);
      await expect.element(merge).toBeInViewport({ ratio: 1 });
      await expect.element(box.getByText("3 things were not checked")).toBeInViewport();
      await box.getByRole("button", { name: "Read all" }).click();
      await expect.element(box.getByRole("button", { name: "Show less" })).toBeInTheDocument();
      await expect.element(merge).toBeInViewport({ ratio: 1 });
    },
  );

  it("opens at its own button, and then says how many are really out of sight", async () => {
    await using _screen = await noted("result").show({}, 1152, 700);
    const all = box.getByRole("button", { name: "Read all" });
    await expect.element(all).toHaveAttribute("aria-expanded", "false");
    await all.click();
    await expect.element(box.getByRole("button", { name: "Show less" })).toBeVisible();
    await expect.poll(belowTheBox).toBe(2);
    await expect.element(box.getByText("And 2 more.")).toBeVisible();
    // The keyboard can scroll it, and at its end nothing is out of sight.
    await expect.element(list).toHaveAttribute("tabindex", "0");
    list.element().scrollTop = list.element().scrollHeight;
    await expect.element(box.getByText(/^And \d+ more/)).not.toBeInTheDocument();
    await expect.element(page.getByRole("button", { name: /^Merge into/ })).toBeInViewport();
  });

  it("begins in sight on a phone with letters twice as large", async () => {
    await using _screen = await noted("result").show({ whole: "result" }, 390, 844);
    await page.viewport(390, 844);
    using _letters = lettersLike("fontSize", "200%");
    // The button under the answer breaks its words, so that its end is in the window too.
    const whole = page.getByRole("button", { name: /^Show the whole answer/ });
    await expect.element(whole).toBeInTheDocument();
    await expect.poll(() => whole.element().getBoundingClientRect().right).toBeLessThan(390);
    await page.getByRole("button", { name: "3 not checked" }).click();
    await expect.element(box).toHaveFocus();
    await expect.element(points.first()).toBeInViewport({ ratio: 1 });
    // There the whole panel scrolls, so nothing is cut in a small box inside of it.
    const { clientHeight, scrollHeight } = list.element();
    expect(clientHeight).toBe(scrollHeight);
    expect(textOf(points.first())).toMatch(/wrote this in “Build the retry queue”\.Read all$/);
    await expect.element(points.last()).toBeInViewport();
    // The way there moves the panel, and never the window with its head.
    await expect.element(page.getByRole("heading", { name: /Retry failed/ })).toBeInViewport();
  });
});

describe("one line of what nobody checked", () => {
  it("needs no number, no button and no second stop of the keyboard", async () => {
    await using _screen = await noted("result", notes.slice(1, 2)).show();
    await expect.element(box.getByText("Not checked, before you merge")).toBeVisible();
    await aMoment();
    expect(box.getByRole("button").elements()).toHaveLength(0);
    expect(list.element().hasAttribute("tabindex")).toBe(false);
  });
});

describe("the lists of one receipt", () => {
  it("have the same number, and what is true of every command is no line of them", async () => {
    await using _screen = await liveExample("done").show({ page: "receipt" });
    const section = page.getByRole("region", { name: "Not proved", exact: true });
    await expect.element(points.first()).toBeVisible();
    await expect
      .poll(() => section.getByRole("listitem").elements().length)
      .toBe(points.elements().length);
    const limit = section.getByText("A command proves only what it looks at.");
    await expect.element(limit).toBeVisible();
    expect(limit.element().closest("li")).toBeNull();
  });
});

describe("a list that could not be read again", () => {
  it.each(["drawing", "receipt"] as const)("says so on the %s, and is asked again", async (at) => {
    let isLost = false;
    const live = liveExample("done", ({ runResult }) => ({
      runResult: (input) => (isLost ? Promise.reject(new Error("no")) : runResult(input)),
    }));
    await using _screen = await live.show({ page: at });
    await expect.element(points.first()).toBeVisible();
    const old = box.getByText("This list may be old.");
    expect(old.elements()).toHaveLength(0);
    isLost = true;
    live.change((run) => ({ ...run, endedAt: "2026-12-24T12:00:00.000Z" }));
    await expect.element(old).toBeVisible();
    // The question before a merge reads what is open anew.
    await expect.element(page.getByRole("button", { name: /^Merge into/ })).toBeEnabled();
    isLost = false;
    await box.getByRole("button", { name: "Try again" }).click();
    await expect.element(old).not.toBeInTheDocument();
    await expect.element(points.first()).toBeVisible();
  });
});

it("says of an old list also in the question before a merge, which can still be answered", async () => {
  let isLost = false;
  const live = liveExample("done", ({ runResult }) => ({
    runResult: (input) => (isLost ? Promise.reject(new Error("no")) : runResult(input)),
  }));
  await using _screen = await live.show({ page: "receipt" });
  await expect.element(points.first()).toBeVisible();
  isLost = true;
  live.change((run) => ({ ...run, endedAt: "2026-12-24T12:00:00.000Z" }));
  await page.getByRole("button", { name: /^Merge into/ }).click();
  const dialog = page.getByRole("dialog");
  const old = dialog.getByText("This list may be old.");
  await expect.element(old).toBeVisible();
  await expect.element(dialog.getByRole("button", { name: /^Merge/ })).toBeEnabled();
  isLost = false;
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect.element(old).not.toBeInTheDocument();
  await expect.element(dialog.getByRole("button", { name: /^Merge/ })).toBeEnabled();
});

it("says of an old list also in the table of the comparison", async () => {
  let isLost = false;
  const live = liveExample("two-paths", ({ runResult }) => ({
    runResult: (input) => (isLost ? Promise.reject(new Error("no")) : runResult(input)),
  }));
  await using _screen = await live.show({ page: "compare" });
  const old = page.getByText("This list may be old.");
  await expect.element(page.getByText("2 files outside the project.").first()).toBeVisible();
  expect(old.elements()).toHaveLength(0);
  isLost = true;
  live.change((run) => ({ ...run, endedAt: "2026-12-24T12:00:00.000Z" }));
  // For each path once in the table and once beside its button.
  await expect.poll(() => old.elements()).toHaveLength(4);
});

describe("a result that never comes", () => {
  it.each([
    ["done", { page: "drawing" }],
    ["done", { page: "receipt" }],
    ["two-paths", { page: "compare" }],
  ] as const)("is asked for a few times and not for ever, in %s %o", async (name, at) => {
    let asked = 0;
    const live = liveExample(name, () => ({
      runResult: () => {
        asked += 1;
        return Promise.reject(new Error("no"));
      },
    }));
    await using _screen = await live.show(at);
    await expect.element(page.getByRole("button", { name: "Try again" }).first()).toBeVisible();
    await aMoment();
    const atRest = asked;
    // Each part of the page that shows it asks once more for itself at the most.
    expect(atRest).toBeLessThan(12);
    await aMoment();
    await aMoment();
    expect(asked).toBe(atRest);
    await page.getByRole("button", { name: "Try again" }).first().click();
    await aMoment();
    expect(asked).toBe(atRest + 1);
  });
});

describe("the words of an agent", () => {
  it("stand in a frame of their own, with who said them, and nothing of the app is in it", async () => {
    await using _screen = await liveExample("result").show();
    const words = page.getByRole("blockquote").first();
    await expect.element(words).toBeVisible();
    expect(textOf(words)).toMatch(/^\S?Codex said this in/);
    expect(Number.parseFloat(getComputedStyle(words.element()).borderLeftWidth)).toBeGreaterThan(1);
    await expect.element(words.getByRole("table")).toBeInTheDocument();
    await expect.element(page.getByText("3 files changed in the project")).toBeVisible();
    expect(textOf(words)).not.toContain("changed in the project");
    expect(words.getByRole("button", { name: /^Show the whole/ }).elements()).toHaveLength(0);
  });
});
