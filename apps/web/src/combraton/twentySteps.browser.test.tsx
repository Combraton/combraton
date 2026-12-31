// The largest drawing, with twenty steps and eight commands: all of it can be seen, moved and read, and
// every page that lists its steps or its commands has all of them.
import { twenty } from "@combraton/web/examples/twenty.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { fakeTimers } from "../../test/render";
import { ends, isClear } from "./clearSight";
import { ground, keptSteps, opener, showDrawing, steps } from "./drawnExample";
import { liveExample } from "./liveExample";
import { aSecond } from "./oneCommand";
import { aReading, pressRun } from "./pressRun";
import { click, deciding, proposal, readFirst, shown } from "./proposedExample";
import { listed, row } from "./runsExample";

const proposed = () => twenty.answers!["twenty-proposed"]!.showProposal!({} as never);

const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
const plan = page.getByRole("complementary", { name: "The whole workflow" });
const boxOf = (element: Element) => element.getBoundingClientRect();
const cards = () => [...document.querySelectorAll("[data-step]")];

/** The cards that are not whole on the ground, or that a bar or a button lies on. */
const hidden = () => {
  const { left, right, top, bottom } = boxOf(ground());
  return cards().flatMap((one) => {
    const box = boxOf(one);
    const isInside =
      box.left >= left && box.right <= right && box.top >= top && box.bottom <= bottom;
    const inMiddle = document.elementFromPoint(
      (box.left + box.right) / 2,
      (box.top + box.bottom) / 2,
    );
    return isInside && one.contains(inMiddle) ? [] : [one.getAttribute("data-step")];
  });
};

describe("the drawing", () => {
  it.each([1440, 1152, 390])("is all in sight after Fit, %i px wide", async (width) => {
    await using _screen = await showDrawing("twenty-steps", width);
    expect(steps()).toHaveLength(20);
    await button("Fit").click();
    await expect.poll(hidden).toEqual([]);
  });

  it("can be moved card by card, and Tidy puts them back", async () => {
    await using _screen = await showDrawing("twenty-steps");
    // Beside the card above it, because the ground may move too.
    const away = () =>
      Math.round(boxOf(opener("move_the_receipts")).left - boxOf(opener("move_the_refunds")).left);
    await button("Fit").click();
    await expect.poll(hidden).toEqual([]);
    expect(away()).toBe(0);
    opener("move_the_receipts").focus();
    await userEvent.keyboard("{Alt>}{ArrowRight}{ArrowRight}{/Alt}");
    await expect.poll(away).toBeGreaterThan(10);
    expect(keptSteps()).toEqual(["move_the_receipts"]);
    await button("Tidy").click();
    await expect.poll(away).toBe(0);
    expect(steps()).toHaveLength(20);
  });

  it("shows a proposed change on its cards", async () => {
    await using _screen = await liveExample("twenty-proposed").show({ whole: "chat" });
    const drawing = page.getByRole("main");
    const says = (name: RegExp) =>
      expect.element(drawing.getByRole("button", { name })).toBeInTheDocument();
    await says(/^New\. Write down the rules/);
    await says(/^Changed\. Run the card tests/);
    await says(/^Removed\. Look at the old fields/);
  });

  it("warns once of a review that goes, with every step after it, and Apply waits for that", async () => {
    using _time = fakeTimers();
    const live = deciding("twenty-proposed", {}, await proposed());
    await using _screen = await live.show({ whole: "chat" }, 390, 700);
    await shown();
    const warning = proposal.getByText(
      "“Clean up the old code”, “Run all the tests”, “Check the types”, “Check the style” and “Decide what happens” no longer wait for the review “Look at the old fields”.",
    );
    await expect.element(warning).toBeInTheDocument();
    // Neither among the warnings nor below is it said once more.
    expect(proposal.element().textContent.split(/no longer waits? for/)).toHaveLength(2);
    // Out of sight it is not read, so one press is not enough.
    proposal.getByText("After Apply").element().scrollIntoView();
    expect(isClear(ends(warning.element())[0]!, warning.element())).toBe(false);
    aSecond();
    click();
    await expect.element(readFirst).toBeVisible();
    expect(live.sent).toEqual([]);
  });
});

describe("Run", () => {
  it("leads through all eight commands and then starts", async () => {
    const began: object[] = [];
    const example = liveExample("twenty-steps", () => ({
      startRun: async (input) => {
        began.push(input);
        return { runId: "first" };
      },
    }));
    await using _screen = await example.show();
    await button("Run").click();
    await expect.poll(() => document.querySelectorAll("aside [data-command] code").length).toBe(8);
    expect(began).toHaveLength(0);
    // Each press leads to the first command that is not read yet.
    const isRead = () => button("Run").element().getAttribute("data-starts") === "true";
    for (let presses = 0; presses < 8 && !isRead(); presses += 1) {
      await button("Run").click();
      await aReading();
    }
    await pressRun();
    await expect.poll(() => began).toHaveLength(1);
  });
});

describe("after its run", () => {
  it("has every step in “All steps”", async () => {
    await using _screen = await liveExample("twenty-done").show({ page: "steps" });
    await button("Times").click();
    const lines = page.getByRole("region", { name: "All steps" }).getByRole("listitem");
    await expect.poll(() => lines.elements().length).toBe(20);
  });

  it("is in the list of runs", async () => {
    await using _screen = await liveExample("twenty-done").show(listed);
    await expect.element(row(1)).toBeVisible();
    expect(steps()).toHaveLength(20);
  });

  it("can start again from a late step, and says how many are taken over", async () => {
    await using _screen = await liveExample("twenty-done").show({
      page: "from",
      runId: "twenty-done-run-2",
      stepId: "clean_up_the_old_code",
    });
    const question = page.getByRole("complementary", { name: "Start from step 16" });
    await expect.element(question.getByText(/^15 steps are taken over from run/)).toBeVisible();
    // The three commands that run again are to be read, and no other one.
    await expect.poll(() => document.querySelectorAll("aside [data-command] code").length).toBe(3);
  });

  it("gets a schedule only with all nine commands on the page, each of them whole", async () => {
    await using _screen = await liveExample("twenty-done").show({ page: "schedule" });
    const texts = () => [...document.querySelectorAll<HTMLElement>("[data-agreed] code")];
    // Nine commands, the folder and the files.
    await expect.poll(() => texts().length).toBe(11);
    for (const text of texts()) {
      text.scrollIntoView({ block: "center" });
      await expect.poll(() => ends(text).every((one) => isClear(one, text))).toBe(true);
    }
  });
});

it("a copy leads through its eleven steps for agents, one by one", async () => {
  // Eleven real seconds of reading are too much for one test on a slow computer.
  using _time = fakeTimers();
  await using _screen = await liveExample("twenty-copy").show({ whole: "plan" });
  const marked = () =>
    cards().filter((one) => one.textContent.includes("Written for the old goal")).length;
  await expect.poll(marked).toBe(11);
  await plan.getByRole("button", { name: "Read them one by one" }).click();
  for (let left = 10; left >= 0; left -= 1) {
    // A step counts as read after a second in clear sight, and that begins only once it is there.
    const afterASecond = () => {
      aSecond();
      return marked();
    };
    await expect.poll(afterASecond, { timeout: 5000 }).toBe(left);
    if (left > 0) await button("Next step").click();
  }
  await expect.element(button("Next step")).not.toBeInTheDocument();
});
