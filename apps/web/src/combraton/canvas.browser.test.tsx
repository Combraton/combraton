// Moving and zooming a drawing in a real browser, as a person does it.
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";

const drawing = () => document.querySelector<HTMLElement>("[aria-label='The drawing']")!;
const ground = () => drawing().parentElement!.parentElement!;
const place = (stepId: string) =>
  document.querySelector(`[data-step="${stepId}"]`)!.getBoundingClientRect();
// Whether nothing lies over the card: not the strip, not the bar, not a panel, not the edge.
const inSight = (stepId: string) => {
  const { left, right, top, bottom } = place(stepId);
  return [
    [left + 4, top + 4],
    [right - 4, top + 4],
    [left + 4, bottom - 4],
    [right - 4, bottom - 4],
  ].every(([x = 0, y = 0]) => {
    const found = document.elementFromPoint(x, y);
    return found?.closest("[data-step]")?.getAttribute("data-step") === stepId;
  });
};
const size = () => place("build").width;

function press(kind: string, x: number, y: number) {
  const more = { bubbles: true, pointerId: 1, pointerType: "mouse", button: 0 };
  const at = kind === "pointerdown" ? drawing() : ground();
  at.dispatchEvent(new PointerEvent(kind, { ...more, clientX: x, clientY: y }));
}

describe("the ground of a drawing", () => {
  it("moves with the mouse, and Fit brings the drawing back", async () => {
    await using screen = await liveExample("running").show({}, 1100);
    await expect.element(screen.getByRole("button", { name: "Fit" })).toBeVisible();
    ground().setPointerCapture = () => undefined;
    const middle = () => {
      const { left, right } = drawing().getBoundingClientRect();
      return (left + right) / 2;
    };
    const [before, wasMiddle] = [place("build"), middle()];
    press("pointerdown", 400, 300);
    press("pointermove", 460, 340);
    press("pointerup", 460, 340);
    await expect.poll(() => Math.round(place("build").left - before.left)).toBe(60);
    expect(Math.round(place("build").top - before.top)).toBe(40);
    await screen.getByRole("button", { name: "Fit" }).click();
    // Fit may make it smaller, but always puts it in the middle again.
    await expect.poll(() => Math.abs(middle() - wasMiddle)).toBeLessThan(2);
  });

  it("zooms with the buttons and the keys, but not while something is written", async () => {
    await using screen = await liveExample("running").show({}, 1100);
    const larger = screen.getByRole("button", { name: "Zoom in" });
    await expect.element(larger).toBeVisible();
    const before = size();
    await larger.click();
    await expect.poll(size).toBeGreaterThan(before * 1.1);
    document.querySelector<HTMLElement>("[data-step='build'] button")!.focus();
    await userEvent.keyboard("-");
    await expect.poll(size).toBeCloseTo(before, 0);
    await userEvent.keyboard("+");
    await expect.poll(size).toBeGreaterThan(before * 1.1);
    await userEvent.keyboard("f");
    await expect.poll(size).toBeCloseTo(before, 0);
  });

  it("leaves the keys alone while a note is written, and moves nothing under the hand", async () => {
    await using screen = await liveExample("question").show({}, 1100);
    await screen.getByRole("button", { name: "Send it back with a note" }).click();
    const note = screen.getByRole("textbox", { name: "What should be different?" });
    await expect.element(note).toHaveFocus();
    const before = place("window");
    await userEvent.keyboard("f - + =");
    await expect.element(note).toHaveValue("f - + =");
    await aMoment();
    expect(place("window").width).toBe(before.width);
    expect(place("window").top).toBe(before.top);
  });

  it("takes the keys after the empty ground was clicked, which is no moving", async () => {
    await using screen = await liveExample("running").show({}, 1100);
    await expect.element(screen.getByRole("button", { name: "Fit" })).toBeVisible();
    const before = place("build");
    await userEvent.click(ground(), { position: { x: 20, y: 300 } });
    await userEvent.keyboard("+");
    await expect.poll(size).toBeGreaterThan(before.width * 1.1);
  });

  it("zooms at the pointer with ctrl and the wheel", async () => {
    await using screen = await liveExample("running").show({}, 1100);
    await expect.element(screen.getByRole("button", { name: "Fit" })).toBeVisible();
    const before = place("build");
    const pinch = { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -20 };
    ground().dispatchEvent(
      new WheelEvent("wheel", { ...pinch, clientX: before.left, clientY: before.top }),
    );
    await expect.poll(size).toBeGreaterThan(before.width * 1.1);
    expect(Math.abs(place("build").left - before.left)).toBeLessThan(2);
    expect(Math.abs(place("build").top - before.top)).toBeLessThan(2);
  });

  it("shows all of twelve steps after Fit, and keeps them readable before it", async () => {
    await using screen = await liveExample("twelve-steps").show({}, 1100);
    const fit = screen.getByRole("button", { name: "Fit" });
    await expect.element(fit).toBeVisible();
    const cards = [...document.querySelectorAll<HTMLElement>("[data-step]")];
    const ids = cards.map(({ dataset }) => dataset.step ?? "");
    expect(cards[0]!.getBoundingClientRect().width).toBeGreaterThan(264 * 0.84);
    expect(ids.every(inSight)).toBe(false);
    await fit.click();
    await expect.poll(() => ids.every(inSight)).toBe(true);
  });

  it("brings a card into sight when the keyboard reaches it", async () => {
    await using screen = await liveExample("twelve-steps").show({}, 1100);
    await expect.element(screen.getByRole("button", { name: "Fit" })).toBeVisible();
    const ids = [...document.querySelectorAll<HTMLElement>("[data-step]")].map(
      ({ dataset }) => dataset.step ?? "",
    );
    document.querySelector<HTMLElement>("[data-step] button")!.focus();
    await userEvent.keyboard("{End}");
    await expect.poll(() => inSight(ids.at(-1) ?? "")).toBe(true);
  });

  it("keeps the open card in sight beside its panel, also after it was moved away", async () => {
    await using screen = await liveExample("twelve-steps").show({}, 1100);
    await expect.element(screen.getByRole("button", { name: "Fit" })).toBeVisible();
    const cards = [...document.querySelectorAll<HTMLElement>("[data-step]")];
    const last = cards.at(-1)!;
    ground().scrollBy(300, 0);
    last.querySelector("button")!.click();
    await expect.element(screen.getByRole("button", { name: "Close" })).toBeVisible();
    await expect.poll(() => inSight(last.dataset.step ?? "")).toBe(true);
  });

  it("stands in the middle again after a panel was opened and closed", async () => {
    await using screen = await liveExample("one-step").show({}, 1100);
    await expect.element(screen.getByRole("button", { name: "Fit" })).toBeVisible();
    const card = document.querySelector<HTMLElement>("[data-step]")!;
    const middle = () => {
      const [one, all] = [card.getBoundingClientRect(), ground().getBoundingClientRect()];
      return Math.round((one.left + one.right - all.left - all.right) / 2);
    };
    await expect.poll(middle).toBe(0);
    for (const _again of [1, 2, 3]) {
      card.querySelector("button")!.click();
      const close = screen.getByRole("button", { name: "Close" });
      await expect.element(close).toBeVisible();
      await expect.poll(middle).toBe(0);
      await close.click();
      await expect.poll(() => ground().clientWidth).toBe(1100);
      await aMoment();
      expect(middle()).toBe(0);
    }
  });

  it.each(["still", "scrolling"])("stays with the person when a card grows, %s", async (hand) => {
    const live = liveExample("running");
    await using screen = await live.show({}, 1100);
    await expect.element(screen.getByRole("button", { name: "Fit" })).toBeVisible();
    const line = "Reads every file that sends a message, one after the other, and takes notes.";
    const high = place("read").height;
    let [read, build] = [place("read"), place("build")];
    const grow = () => {
      [read, build] = [place("read"), place("build")];
      live.change((run) => ({ ...run, steps: run.steps.map((one) => ({ ...one, line })) }));
    };
    if (hand === "scrolling") ground().addEventListener("scroll", grow, { once: true });
    ground().scrollBy(40, 60);
    await aMoment();
    if (hand === "still") grow();
    await expect.poll(() => place("read").height).toBeGreaterThan(high + 5);
    await aMoment();
    expect(place("build").top).toBeGreaterThan(build.top + 5);
    expect(Math.abs(place("read").left - read.left)).toBeLessThan(1);
    expect(Math.abs(place("read").top - read.top)).toBeLessThan(1);
    expect(place("read").width).toBe(read.width);
  });

  it("stays with the person when the ground gets smaller while they scroll", async () => {
    await using screen = await liveExample("twelve-steps").show({}, 1100);
    await expect.element(screen.getByRole("button", { name: "Fit" })).toBeVisible();
    const start = ground().scrollTop;
    let isScrolling = false;
    ground().addEventListener("scroll", () => (isScrolling = true), { once: true });
    ground().scrollBy(0, 200);
    await expect.poll(() => isScrolling).toBe(true);
    // Both at once: the next scroll is told before the new size has been measured.
    ground().style.bottom = "60px";
    ground().scrollBy(0, 20);
    await aMoment();
    expect(ground().scrollTop - start).toBeGreaterThan(120);
  });

  it("goes to the step that begins to wait, as long as the person has moved nothing", async () => {
    const live = liveExample("question");
    live.change((run) => ({ ...run, requests: [], steps: run.steps.slice(0, 1) }));
    await using screen = await live.show({}, 420);
    await expect.element(screen.getByRole("button", { name: "Fit" })).toBeVisible();
    live.change((run) => ({
      ...run,
      steps: [
        ...run.steps,
        { ...run.steps[0]!, stepId: "tests", state: "failed", line: "1 of 38 tests failed." },
      ],
    }));
    await expect.poll(() => inSight("tests")).toBe(true);
  });

  it("holds still while a note is written, also when another step asks something", async () => {
    const live = liveExample("question");
    await using screen = await live.show({}, 1100);
    await screen.getByRole("button", { name: "Send it back with a note" }).click();
    await expect.element(screen.getByRole("textbox")).toHaveFocus();
    await aMoment();
    const [before, high] = [place("window"), place("read").height];
    live.change((run) => ({
      ...run,
      requests: [...run.requests, { ...run.requests[0]!, requestId: "another", stepId: "read" }],
    }));
    await expect.poll(() => place("read").height).toBeGreaterThan(high + 20);
    expect(place("window").width).toBe(before.width);
  });

  it("goes on by itself after a note was sent", async () => {
    const live = liveExample("question");
    await using screen = await live.show({}, 1100);
    const before = place("window").width;
    await screen.getByRole("button", { name: "Send it back with a note" }).click();
    await expect.element(screen.getByRole("textbox")).toHaveFocus();
    live.change((run) => ({ ...run, requests: [] }));
    // The card without its answers is smaller, so the drawing can stand larger again.
    await expect.poll(() => place("window").width).toBeGreaterThan(before * 1.1);
  });
});
