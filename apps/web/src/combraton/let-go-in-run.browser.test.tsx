// What becomes of a card of a run when it is let go, and what is no way to move one.
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { card, ground, keptSteps, opener, showDrawing, showMoved } from "./drawnExample";
import { boxOf, dragTo, hides, holdAt, kept } from "./handOnCards";
import { aMoment, liveExample, rememberPanel } from "./liveExample";

const button = (name: string | RegExp) => page.getByRole("button", { name });

describe("a card that is held with Alt", () => {
  it("is put down beside the others when another one is dragged", async () => {
    await using _screen = await showDrawing("running");
    const top = boxOf("plan").top;
    opener("plan").focus();
    await userEvent.keyboard("{Alt>}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}");
    await expect.poll(() => hides("plan", "window")).toBe(true);
    await dragTo("tests", 1010, 480);
    await userEvent.keyboard("{/Alt}");
    await aMoment();
    expect(Math.abs(boxOf("plan").top - top)).toBeGreaterThan(20);
    expect(hides("plan", "window") || hides("plan", "build")).toBe(false);
    expect(keptSteps().toSorted()).toEqual(["plan", "tests"]);
  });

  it("is kept under its own path when the other one is chosen", async () => {
    await using _screen = await showDrawing("two-paths");
    await button(/^New path$/).click();
    await expect.poll(() => card("tests")).not.toBeNull();
    opener("tests").focus();
    await userEvent.keyboard("{Alt>}{ArrowRight}{ArrowRight}");
    const first = button(/^First path$/);
    await first.click();
    await expect.element(first).toHaveAttribute("aria-pressed", "true");
    await userEvent.keyboard("{/Alt}");
    await aMoment();
    expect(kept()).toMatchObject([
      { workId: "two-paths second", cards: { tests: { x: 48, y: 0 } } },
    ]);
  });

  it("is put down when the keyboard goes on to something else", async () => {
    await using _screen = await showDrawing("running");
    opener("plan").focus();
    await userEvent.keyboard("{Alt>}{ArrowRight}");
    await aMoment();
    expect(kept()).toEqual([]);
    opener("tests").focus();
    await expect.poll(keptSteps).toEqual(["plan"]);
    await userEvent.keyboard("{ArrowRight}{/Alt}");
    await expect.poll(() => keptSteps().toSorted()).toEqual(["plan", "tests"]);
  });
});

it("Alt and an arrow on an answer or a link inside a card do not move it", async () => {
  await using screen = await showDrawing("question");
  const before = boxOf("window").left;
  const answers = [...card("window").querySelectorAll<HTMLElement>("[data-request] button")];
  expect(answers.length).toBeGreaterThan(1);
  for (const answer of answers) {
    answer.focus();
    expect(document.activeElement).toBe(answer);
    await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
  }
  await aMoment();
  expect(boxOf("window").left).toBeCloseTo(before, 0);
  expect(kept()).toEqual([]);
  // The card itself still goes with them.
  opener("window").focus();
  await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
  await expect.poll(keptSteps).toEqual(["window"]);
  await expect.element(screen.getByText(/moved right\. It is 1 step right/)).toBeInTheDocument();
});

describe("a card that is let go over another one", () => {
  it("goes up when that is nearest, and not down past the other", async () => {
    // "Plan" stands alone at the side, with free ground above it.
    await using _screen = await showMoved("running", { plan: { x: 400, y: 200 } });
    const [plan, { height }] = [boxOf("plan"), boxOf("tests")];
    const top = plan.top - height + 12;
    const hand = await holdAt("tests", plan.left, top);
    expect(hides("tests", "plan")).toBe(true);
    await hand.letGo();
    await expect.poll(() => hides("tests", "plan")).toBe(false);
    expect(boxOf("tests").bottom).toBeLessThanOrEqual(boxOf("plan").top);
    expect(top - boxOf("tests").top).toBeLessThan(60);
  });

  it("is said to have gone aside, when it was held with Alt", async () => {
    await using screen = await showDrawing("running");
    opener("plan").focus();
    await userEvent.keyboard("{Alt>}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}");
    await expect.element(screen.getByText(/^“Plan the retry rules” moved down\./)).toBeVisible();
    const held = boxOf("plan");
    await userEvent.keyboard("{/Alt}");
    await expect.poll(() => hides("plan", "window")).toBe(false);
    const now = boxOf("plan");
    const [x, y] = [now.left - held.left, now.top - held.top];
    const way = Math.abs(x) > 1 ? (x < 0 ? "left" : "right") : y < 0 ? "up" : "down";
    expect(way).not.toBe("down");
    const said = new RegExp(`^“Plan the retry rules” moved ${way}\\.`);
    await expect.element(screen.getByText(said)).toBeInTheDocument();
  });
});

it("a card that is dragged while a note is written leaves the drawing still after the note", async () => {
  localStorage.clear();
  using _panel = rememberPanel("hidden");
  const live = liveExample("question");
  await using screen = await live.show();
  await screen.getByRole("button", { name: "Send it back with a note" }).click();
  await screen.getByRole("textbox").fill("Ask the shop first.");
  await dragTo("tests", 1010, ground().clientHeight / 2);
  await expect.poll(keptSteps).toEqual(["tests"]);
  const before = boxOf("read");
  live.change((run) => ({
    ...run,
    state: "running",
    requests: [],
    steps: run.steps.map((step) =>
      step.stepId === "window" ? { ...step, state: "waiting" as const } : step,
    ),
  }));
  await expect.element(screen.getByRole("textbox")).not.toBeInTheDocument();
  await aMoment();
  expect(boxOf("read").left).toBeCloseTo(before.left, 0);
  expect(boxOf("read").top).toBeCloseTo(before.top, 0);
});
