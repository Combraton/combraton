// A press on a drawing that does not end as usual, and one that ends while the hand still moves.
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import {
  arrows,
  card,
  ground,
  keptSteps,
  opener,
  pointerOn,
  port,
  showDrawing,
  steps,
} from "./drawnExample";
import { aMoment } from "./liveExample";

const place = (stepId: string) => opener(stepId).getBoundingClientRect();
const isDragged = (stepId: string) => card(stepId).className.includes("shadow-raised");
const line = () => document.querySelector("svg.z-20 path");

// Takes hold of a card and moves it 60 px to the right.
async function hold(stepId: string, start?: Partial<PointerEventInit>) {
  const { left, top } = place(stepId);
  const send = pointerOn(opener(stepId), start);
  await send("pointerdown", left + 20, top + 20);
  await send("pointermove", left + 80, top + 20);
  return {
    send,
    from: left,
    /** So far from where the card was taken. */
    to: (kind: string, far: number, more?: Partial<PointerEventInit>) =>
      send(kind, left + 20 + far, top + 20, more),
  };
}

describe("a drag of a card that ends in an unusual way", () => {
  it.each([
    ["the end of the press never arrived", { kind: "pointermove", buttons: 0 }],
    ["the pointer was taken away", { kind: "lostpointercapture" }],
    ["the browser gave it up", { kind: "pointercancel" }],
  ])("puts the card back when %s", async (_why, { kind, ...more }) => {
    await using _screen = await showDrawing();
    const hand = await hold("tests");
    expect(isDragged("tests")).toBe(true);
    await hand.to(kind, 90, more);
    await expect.poll(() => isDragged("tests")).toBe(false);
    await hand.to("pointermove", 200, { buttons: 0 });
    await aMoment();
    expect(Math.round(place("tests").left - hand.from)).toBe(0);
    expect(keptSteps()).toEqual([]);
  });

  it("puts the card back when the window loses the keyboard, or an agent draws again", async () => {
    await using screen = await showDrawing();
    const first = await hold("tests");
    window.dispatchEvent(new Event("blur"));
    await expect.poll(() => isDragged("tests")).toBe(false);
    await first.to("pointerup", 60);

    const second = await hold("tests");
    screen.changeWork((work) => ({ ...work, state: "drawing" }));
    await expect.poll(() => isDragged("tests")).toBe(false);
    screen.changeWork((work) => ({ ...work, state: "draft" }));
    await second.to("pointermove", 200);
    await second.to("pointerup", 200);
    await aMoment();
    expect(Math.round(place("tests").left - second.from)).toBe(0);
    expect(keptSteps()).toEqual([]);
  });

  it("hears only the finger or the button that began it", async () => {
    await using _screen = await showDrawing();
    const { left, top, width, bottom } = card("read").getBoundingClientRect();
    const middle = left + width / 2;
    const first = pointerOn(port("read"), { pointerType: "touch" });
    await first("pointerdown", middle, bottom);
    await first("pointermove", middle, bottom + 40);
    expect(line()).not.toBeNull();
    const other = pointerOn(opener("build"), { pointerType: "touch", pointerId: 2 });
    await other("pointerdown", place("build").left + 30, place("build").top + 20);
    await other("pointerup", place("build").left + 30, place("build").top + 20);
    expect(line()).not.toBeNull();
    await first("pointermove", left + 20, top + 20);
    await first("pointerup", left + 20, top + 20);
    await expect.poll(line).toBeNull();
    expect(arrows()).not.toContain("read build");
  });

  it("does not begin with ctrl and a click, which opens a menu on a Mac", async () => {
    await using _screen = await showDrawing();
    const { left, top } = place("tests");
    const send = pointerOn(opener("tests"), { ctrlKey: true });
    await send("pointerdown", left + 20, top + 20);
    await send("pointermove", left + 120, top + 20);
    await aMoment();
    expect(isDragged("tests")).toBe(false);
  });
});

describe("a card that is let go", () => {
  it("lies where the hand let it go, however fast that was", async () => {
    await using _screen = await showDrawing();
    const hand = await hold("tests");
    // No picture was painted between the last move and the end.
    void hand.to("pointermove", 140);
    await hand.to("pointerup", 200);
    await expect.poll(() => Math.round(place("tests").left - hand.from)).toBe(200);
    const { left, top } = place("plan");
    const quick = pointerOn(opener("plan"));
    await quick("pointerdown", left + 20, top + 20);
    await quick("pointerup", left + 170, top + 20);
    await expect.poll(() => Math.round(place("plan").left - left)).toBe(150);
  });

  it("stays under the pointer when the ground moves meanwhile", async () => {
    await using _screen = await showDrawing();
    const hand = await hold("tests");
    const { left, top } = place("tests");
    ground().scrollBy(40, 60);
    const away = () => Math.hypot(place("tests").left - left, place("tests").top - top);
    await expect.poll(away).toBeLessThan(2);
    await hand.to("pointerup", 60);
  });
});

describe("an arrow that is let go near its beginning", () => {
  it("is a click on the round handle, or nothing, and brings no agent", async () => {
    await using screen = await showDrawing();
    const { left, width, bottom } = card("tests").getBoundingClientRect();
    const middle = left + width / 2;
    const send = pointerOn(port("tests"));
    await send("pointerdown", middle, bottom);
    await send("pointermove", middle + 6, bottom + 24);
    await send("pointerup", middle + 6, bottom + 24);
    await aMoment();
    expect(steps()).toHaveLength(7);
    await send("pointerdown", middle, bottom);
    await send("pointermove", middle + 5, bottom + 2);
    await send("pointerup", middle + 5, bottom + 2);
    await expect.element(screen.getByText(/Choose the step after/)).toBeVisible();
    await userEvent.keyboard("{Escape}");
  });
});
