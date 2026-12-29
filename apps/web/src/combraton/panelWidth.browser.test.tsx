// How the panel of a step shares the page with the drawing. The window is as wide in every case.
import { describe, expect, it } from "vite-plus/test";

import { liveExample } from "./liveExample";

const widths = async (page: number) => {
  await using screen = await liveExample("done").show({ stepId: "build" }, page);
  const panel = screen.getByRole("complementary");
  await expect.element(panel).toBeVisible();
  const { width } = panel.element().getBoundingClientRect();
  const drawing = document.querySelector("main")?.getBoundingClientRect().width;
  return { panel: width, drawing };
};

const largeWidths = async (page: number, letters: string) => {
  const { style } = document.documentElement;
  style.setProperty("font-size", letters, "important");
  try {
    return await widths(page);
  } finally {
    style.removeProperty("font-size");
  }
};

describe("the panel beside the drawing", () => {
  it("needs more room for both with large letters, and never leaves the page", async () => {
    expect(await largeWidths(1440, "150%")).toEqual({ panel: 750, drawing: 690 });
    expect(await largeWidths(1184, "150%")).toEqual({ panel: 780, drawing: 1184 });
    expect(await largeWidths(1184, "200%")).toEqual({ panel: 1040, drawing: 1184 });
    expect(await largeWidths(800, "200%")).toEqual({ panel: 800, drawing: 800 });
  });

  it("leaves the open card in sight wherever the page has room for both", async () => {
    expect(await widths(1144)).toEqual({ panel: 560, drawing: 584 });
    expect(await widths(1143)).toEqual({ panel: 500, drawing: 643 });
    expect(await widths(960)).toEqual({ panel: 500, drawing: 460 });
  });

  it("lies over the drawing on a narrow page, and is all there is on a phone", async () => {
    expect(await widths(959)).toEqual({ panel: 520, drawing: 959 });
    expect(await widths(640)).toEqual({ panel: 520, drawing: 640 });
    expect(await widths(639)).toEqual({ panel: 639, drawing: 639 });
  });
});

// Nothing lies over a corner of the card.
const inSight = (stepId: string) => {
  const card = document.querySelector(`[data-step="${stepId}"]`);
  if (card === null) return false;
  const { left, right, top, bottom } = card.getBoundingClientRect();
  return [left + 4, right - 4].every((x) =>
    [top + 4, bottom - 4].every((y) => card.contains(document.elementFromPoint(x, y))),
  );
};

describe("the open card", () => {
  it.each([1100, 960])("is not covered by its panel on a page of %i px", async (width) => {
    await using screen = await liveExample("done").show({ stepId: "read" }, width);
    await expect.element(screen.getByRole("complementary")).toBeVisible();
    await expect.poll(() => inSight("read")).toBe(true);
    for (const stepId of ["errors", "build", "tests"]) {
      document.querySelector<HTMLElement>(`[data-step="${stepId}"] button`)?.click();
      await expect.poll(() => inSight(stepId)).toBe(true);
    }
  });
});
