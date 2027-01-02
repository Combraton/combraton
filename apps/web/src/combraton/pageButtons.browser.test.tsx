// The buttons that stay at the lower edge of a page, and what lies under them.
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

type Screen = Awaited<ReturnType<ReturnType<typeof liveExample>["show"]>>;

const barOf = (screen: Screen) => {
  const bar = screen.container.querySelector<HTMLElement>("main .sticky.bottom-0");
  if (!bar) throw new Error("The page has no buttons at its lower edge.");
  return bar;
};

// Goes through the page with Tab and gives what had the keyboard while the bar was over it.
async function hiddenFromTheKeyboard(screen: Screen) {
  const bar = barOf(screen);
  const main = bar.closest("main");
  const under: string[] = [];
  let met = 0;
  main?.focus();
  for (let presses = 0; presses < 60; presses += 1) {
    await userEvent.keyboard("{Tab}");
    const at = document.activeElement;
    if (!main?.contains(at) || !at || bar.contains(at)) continue;
    met += 1;
    const edge = bar.getBoundingClientRect().top;
    if (at.getBoundingClientRect().bottom > edge) under.push(at.textContent ?? "");
  }
  expect(met).toBeGreaterThan(3);
  return under;
}

describe("the buttons that stay in sight", () => {
  it("begin where the words of the receipt above them begin", async () => {
    await page.viewport(1440, 900);
    await using screen = await liveExample("result").show({ page: "receipt" });
    const merge = screen.getByRole("button", { name: "Merge into your folder" });
    await expect.element(merge).toBeVisible();
    // The first one stands at the top of the page, the last one in the sheet.
    const title = screen.getByText("Retry failed pickup messages").last().element();
    const [above, below] = [title, merge.element()].map((one) => one.getBoundingClientRect());
    expect(Math.abs((above?.left ?? 0) - (below?.left ?? 99))).toBeLessThan(2);
    const bar = barOf(screen).getBoundingClientRect();
    expect(bar.bottom - (below?.bottom ?? 0)).toBeGreaterThan(8);
  });

  it("never cover what has the keyboard on the comparison", async () => {
    await page.viewport(1440, 900);
    await using screen = await liveExample("two-paths").show({ page: "compare" });
    await expect.element(screen.getByRole("button", { name: "Take the new path" })).toBeVisible();
    expect(await hiddenFromTheKeyboard(screen)).toEqual([]);
  });

  it("never cover what has the keyboard on the receipt of a phone", async () => {
    await page.viewport(360, 760);
    await using screen = await liveExample("two-paths").show({ page: "receipt" }, 360, 700);
    await expect.element(screen.getByRole("button", { name: /^Take the/ })).toBeVisible();
    expect(await hiddenFromTheKeyboard(screen)).toEqual([]);
  });

  it("break their words and go with the page when the letters are large on a phone", async () => {
    await page.viewport(360, 760);
    document.documentElement.style.fontSize = "200%";
    try {
      for (const place of ["compare", "receipt"] as const) {
        await using screen = await liveExample("two-paths").show({ page: place }, 360, 600);
        await expect
          .element(screen.getByRole("button", { name: /^Take the/ }).first())
          .toBeInTheDocument();
        const main = () => barOf(screen).closest("main");
        // The page measures its bar anew with each frame of the browser, so this can take one.
        await expect.poll(() => (main()?.scrollWidth ?? 0) - (main()?.clientWidth ?? 0)).toBe(0);
        // The comparison has more buttons, so there they would cover a good part of the page.
        if (place === "receipt") continue;
        await expect.poll(() => getComputedStyle(barOf(screen)).position).toBe("static");
      }
    } finally {
      document.documentElement.style.removeProperty("font-size");
    }
  });
});
