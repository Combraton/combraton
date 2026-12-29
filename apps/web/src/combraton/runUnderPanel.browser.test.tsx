// A run in a small window, where an open panel lies over the bar of the drawing.
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

const foot = () => page.getByRole("region", { name: "This run" });

// Whether nothing lies over the middle of it.
const isFree = (element: Element) => {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
  return hit !== null && element.contains(hit);
};

describe("a run under a panel that lies over its drawing", () => {
  it.each([900, 640, 360])("can be stopped with a step open, at %i wide", async (width) => {
    const live = liveExample("running");
    await using _screen = await live.show({ stepId: "plan" }, width);
    const stop = foot().getByRole("button", { name: "Stop", exact: true });
    await expect.element(stop).toBeInViewport({ ratio: 1 });
    expect(isFree(stop.element())).toBe(true);
    await stop.click();
    await expect.poll(() => live.sent.map(({ call }) => call)).toContain("stopStep");
  });

  it("leads to the step that waits, from another one that is open", async () => {
    await using screen = await liveExample("question").show({ stepId: "plan" }, 640);
    const panel = screen.getByRole("complementary");
    const before = panel.element().getAttribute("aria-label");
    await foot().getByRole("button").first().click();
    await expect.poll(() => panel.element().getAttribute("aria-label")).not.toBe(before);
    await expect.element(panel.getByText("Needs you").first()).toBeVisible();
  });

  it("stands there for the whole workflow too", async () => {
    await using _screen = await liveExample("running").show({ whole: "plan" }, 640);
    await expect.element(foot()).toBeInViewport({ ratio: 1 });
  });

  it("is left out where the bar can be seen, and when the run is over", async () => {
    {
      await using screen = await liveExample("running").show({ stepId: "plan" }, 1152);
      await expect.element(screen.getByRole("complementary")).toBeVisible();
      await expect.element(foot()).not.toBeInTheDocument();
    }
    {
      await using screen = await liveExample("running").show({}, 640);
      await expect.element(screen.getByRole("button", { name: "Fit" })).toBeInViewport();
      expect(isFree(screen.getByRole("button", { name: "Fit" }).element())).toBe(true);
      await expect.element(foot()).not.toBeInTheDocument();
    }
    await using screen = await liveExample("done").show({ stepId: "plan" }, 640);
    await expect.element(screen.getByRole("complementary")).toBeVisible();
    await expect.element(foot()).not.toBeInTheDocument();
  });
});
