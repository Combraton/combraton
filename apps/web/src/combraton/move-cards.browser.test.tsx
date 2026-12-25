// Moving the cards of a drawing with a real mouse and with the keys.
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { arrow, ground, middleOf, opener, showAgain, showDrawing, steps } from "./drawnExample";

const isOpen = () => document.querySelector("aside") !== null;
const lineTo = (edge: string) => arrow(edge).querySelector("path")!.getAttribute("d");
const place = (stepId: string) => opener(stepId).getBoundingClientRect();

// Puts the middle of a card on a point of the ground, and waits until it is there.
async function dragTo(stepId: string, x: number, y: number) {
  await userEvent.dragAndDrop(opener(stepId), ground(), { targetPosition: { x, y } });
  await expect.poll(() => Math.abs(middleOf(stepId).x - x)).toBeLessThan(2);
  expect(Math.abs(middleOf(stepId).y - y)).toBeLessThan(2);
}

// How far the farthest of the other cards has moved since.
function watchOthers(but: string) {
  const others = () => steps().filter((id): id is string => id !== undefined && id !== but);
  const before = new Map(others().map((id) => [id, middleOf(id)]));
  return () =>
    Math.max(
      ...others().map((id) => {
        const [was, is] = [before.get(id)!, middleOf(id)];
        return Math.hypot(was.x - is.x, was.y - is.y);
      }),
    );
}

describe("a card that is dragged", () => {
  it("goes with the pointer and takes its arrows, and nothing else moves or opens", async () => {
    await using _screen = await showDrawing();
    const [others, line] = [watchOthers("window"), lineTo("plan window")];
    await dragTo("window", 200, 300);
    expect(others()).toBeLessThan(1.5);
    expect(lineTo("plan window")).not.toBe(line);
    expect(isOpen()).toBe(false);
  });

  it("leaves the ground still past the left and the upper edge, also when zoomed", async () => {
    await using screen = await showDrawing();
    await screen.getByRole("button", { name: "Zoom in" }).click();
    for (const [x, y] of [
      [1000, 240],
      [20, 300],
    ] as const) {
      const others = watchOthers("window");
      await dragTo("window", x, y);
      expect(others()).toBeLessThan(1.5);
    }
    // The ground has grown under it, so that the whole card can still be reached.
    ground().scrollBy(-200, 0);
    await expect.poll(() => middleOf("window").x).toBeGreaterThan(150);
  });

  it("opens its panel when it is only clicked", async () => {
    await using _screen = await showDrawing();
    await userEvent.click(opener("plan"));
    await expect.poll(isOpen).toBe(true);
    expect(localStorage.getItem("combraton.moved-cards") ?? "").not.toContain("plan");
  });

  it("goes back when Escape is pressed before it is let go", async () => {
    await using screen = await showDrawing();
    const before = place("plan");
    opener("plan").setPointerCapture = () => undefined;
    const send = (kind: string, x: number) =>
      opener("plan").dispatchEvent(
        new PointerEvent(kind, {
          bubbles: true,
          pointerId: 1,
          pointerType: "mouse",
          clientX: x,
          clientY: before.top + 20,
        }),
      );
    send("pointerdown", before.left + 20);
    send("pointermove", before.left + 120);
    await expect.poll(() => Math.round(place("plan").left - before.left)).toBe(100);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => Math.round(place("plan").left - before.left)).toBe(0);
    send("pointerup", before.left + 120);
    expect(screen.getByRole("button", { name: "Tidy" }).query()).toBeNull();
  });
});

describe("the place of a card that was moved", () => {
  it("is kept on this computer, until Tidy puts all back, which can be undone", async () => {
    {
      await using first = await showDrawing();
      await dragTo("tests", 900, 500);
      await expect.element(first.getByRole("button", { name: "Tidy" })).toBeVisible();
    }
    await using screen = await showAgain();
    const tidy = screen.getByRole("button", { name: "Tidy" });
    await expect.element(tidy).toBeVisible();
    const away = () => Math.round(place("tests").left - place("review").left);
    expect(away()).toBeGreaterThan(200);
    await tidy.click();
    await expect.poll(away).toBe(0);
    await expect.element(tidy).not.toBeInTheDocument();
    await screen.getByRole("button", { name: "Undo", exact: true }).last().click();
    await expect.poll(away).toBeGreaterThan(200);
  });

  it("is the same in a run, where no card can be moved", async () => {
    localStorage.clear();
    const moved = [{ workId: "running", cards: { tests: { x: 300, y: 0 } } }];
    localStorage.setItem("combraton.moved-cards", JSON.stringify(moved));
    await using screen = await showAgain("running");
    const away = () => place("tests").left - place("review").left;
    expect(away()).toBeGreaterThan(200);
    const before = away();
    await userEvent.dragAndDrop(opener("tests"), ground(), { targetPosition: { x: 900, y: 300 } });
    expect(away()).toBe(before);
    expect(screen.getByRole("button", { name: "Tidy" }).query()).toBeNull();
    expect(screen.getByRole("toolbar", { name: "Add to the drawing" }).query()).toBeNull();
    expect(localStorage.getItem("combraton.moved-cards")).toBe(JSON.stringify(moved));
  });

  it("changes in steps with Alt and the arrow keys, and is said", async () => {
    await using screen = await showDrawing();
    opener("plan").focus();
    const before = place("plan");
    const step = (24 * before.width) / 264;
    await userEvent.keyboard("{Alt>}{ArrowRight}{ArrowRight}{/Alt}");
    await expect.poll(() => place("plan").left - before.left).toBeCloseTo(2 * step, 0);
    expect(document.activeElement).toBe(opener("plan"));
    await expect.element(screen.getByText("“Plan the retry rules” moved.")).toBeInTheDocument();
  });
});
