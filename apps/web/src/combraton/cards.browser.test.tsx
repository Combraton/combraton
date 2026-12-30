// What can be read and done on the cards of a drawing, in a real browser.
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";

const card = (stepId: string) => document.querySelector<HTMLElement>(`[data-step="${stepId}"]`)!;

// Text of another size for one test, as a person sets it in the browser.
function textSize(size: string) {
  const { style } = document.documentElement;
  style.fontSize = size;
  return { [Symbol.dispose]: () => void style.removeProperty("font-size") };
}

describe("the cards of a drawing", () => {
  it("hold their words, also with text of twice the usual size", async () => {
    using _large = textSize("32px");
    await using screen = await liveExample("running").show({}, 1100);
    await expect.element(screen.getByRole("button", { name: "Fit" })).toBeVisible();
    await aMoment();
    for (const one of document.querySelectorAll<HTMLElement>("[data-step]")) {
      const { right } = one.getBoundingClientRect();
      for (const words of one.querySelectorAll("span")) {
        expect(words.getBoundingClientRect().right).toBeLessThanOrEqual(right + 1);
      }
    }
    expect(card("read").offsetWidth).toBe(528);
  });

  it("change how often a loop goes back, and keep the keyboard at the limit", async () => {
    await using screen = await liveExample("edit").show({}, 1100);
    const more = screen.getByRole("button", { name: "More times for Review the change" });
    await expect.element(more).toBeVisible();
    (more.element() as HTMLElement).focus();
    const times = () => more.element().parentElement?.textContent;
    expect(times()).toBe("at most 2 times");
    for (const most of [3, 4, 5, 5]) {
      await userEvent.keyboard("{Enter}");
      await expect.poll(times).toBe(`at most ${most} times`);
    }
    await expect.element(more).toHaveFocus();
    await expect.element(more).toHaveAttribute("aria-disabled", "true");
  });

  it("let a command be selected that an agent asks to run", async () => {
    await using screen = await liveExample("permission").show({}, 1100);
    await expect.element(screen.getByRole("button", { name: "Allow once" })).toBeVisible();
    const command = card("build").querySelector("pre")!;
    expect(getComputedStyle(command).userSelect).toBe("text");
  });

  it("leave the zoom buttons a place in the line over them where the window is small", async () => {
    using _large = textSize("32px");
    await using screen = await liveExample("running").show({}, 360);
    const zoom = screen.getByRole("group", { name: "Zoom" });
    await expect.element(zoom).toBeVisible();
    const ground = document.querySelector("[aria-label='The drawing']")!.parentElement!
      .parentElement!;
    const [all, column] = [ground.getBoundingClientRect(), zoom.element().getBoundingClientRect()];
    expect(column.left).toBeGreaterThanOrEqual(0);
    expect(column.right).toBeLessThanOrEqual(360);
    expect(column.bottom).toBeLessThanOrEqual(all.top);
    // Nothing lies on them either.
    const { left, top, width, height } = column;
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    expect(zoom.element().contains(hit)).toBe(true);
  });
});

describe("a drawing that could not be made", () => {
  it("says why, where nothing covers it", async () => {
    await using screen = await liveExample("could-not-draw").show({}, 1100);
    const reason = screen.getByText(/gave no answer for 10 minutes/);
    await expect.element(reason).toBeVisible();
    const { left, top, height } = reason.element().getBoundingClientRect();
    expect(document.elementFromPoint(left + 10, top + height / 2)).toBe(reason.element());
  });

  it.each(["could-not-draw", "drawing-change"])(
    "covers no more than its words need: %s",
    async (name) => {
      await using screen = await liveExample(name).show({}, 1100);
      const words = screen.getByText(/gave no answer for 10 minutes|The drawing below stays/);
      await expect.element(words).toBeVisible();
      const strip = words.element().closest(".shadow-card")!;
      expect(strip.getBoundingClientRect().height).toBeLessThan(160);
    },
  );
});
