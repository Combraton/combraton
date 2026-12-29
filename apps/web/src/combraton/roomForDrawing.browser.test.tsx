// What stands beside the drawing covers none of it: the panel, and the buttons that zoom.
import { describe, expect, it } from "vite-plus/test";

import { opener, showDrawing } from "./drawnExample";
import { boxOf, dragTo } from "./handOnCards";
import { liveExample } from "./liveExample";

const boxes = (selector: string) =>
  [...document.querySelectorAll(selector)].map((one) => one.getBoundingClientRect());

/** The cards and the words beside the loops that the page's edge, the panel or a button hides. */
function hiddenParts(): readonly string[] {
  const right = document.querySelector("main")!.getBoundingClientRect().right;
  const [zoom] = boxes("[role='group'][aria-label='Zoom']");
  const parts = [...document.querySelectorAll("[data-step], [aria-label='Loops'] > li")];
  return parts.flatMap((part) => {
    const box = part.getBoundingClientRect();
    const isCut = box.left < 0 || box.right > right;
    const isUnder = zoom && box.right > zoom.left && box.bottom > zoom.top && box.top < zoom.bottom;
    const where = `${Math.round(box.left)} to ${Math.round(box.right)} of ${Math.round(right)}`;
    return isCut || isUnder ? [`${part.textContent.slice(0, 30)}: ${where}`] : [];
  });
}

describe("the room of a drawing", () => {
  it.each([1440, 1184])("is free beside the panel, on a page of %i px", async (width) => {
    await using screen = await liveExample("running").show({}, width);
    await expect.element(screen.getByRole("complementary")).toBeVisible();
    await expect.poll(hiddenParts).toEqual([]);
  });

  it("is free also after a card was moved and the panel opened", async () => {
    await using screen = await showDrawing("running", 1440);
    const { left } = boxOf("tests");
    await dragTo("tests", 940, 480);
    await expect.poll(() => Math.round(boxOf("tests").left - left)).toBeGreaterThan(100);
    await screen.getByRole("button", { name: "Show the whole workflow" }).click();
    await expect.element(screen.getByRole("complementary")).toBeVisible();
    await expect.poll(hiddenParts).toEqual([]);
  });

  it("stays as the person zoomed it when the panel opens", async () => {
    await using screen = await showDrawing("running", 1440);
    await screen.getByRole("button", { name: "Zoom in" }).click();
    const { width } = boxOf("plan");
    opener("plan").click();
    await expect.element(screen.getByRole("complementary")).toBeVisible();
    expect(boxOf("plan").width).toBeCloseTo(width, 0);
  });
});
