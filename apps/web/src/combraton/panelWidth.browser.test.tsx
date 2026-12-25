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

describe("the panel beside the drawing", () => {
  it("leaves the open card in sight wherever the page has room for both", async () => {
    expect(await widths(1144)).toEqual({ panel: 560, drawing: 584 });
    expect(await widths(1143)).toEqual({ panel: 500, drawing: 643 });
    expect(await widths(860)).toEqual({ panel: 500, drawing: 360 });
  });

  it("lies over the drawing on a narrow page, and is all there is on a phone", async () => {
    expect(await widths(859)).toEqual({ panel: 500, drawing: 859 });
    expect(await widths(640)).toEqual({ panel: 500, drawing: 640 });
    expect(await widths(639)).toEqual({ panel: 639, drawing: 639 });
  });
});
