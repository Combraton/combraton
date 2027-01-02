// What stands around a drawing of two paths: the quiet line, the bars, and cards that were moved.
import type { RunView } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { card, showMoved } from "./drawnExample";
import { liveExample, rememberPanel } from "./liveExample";

const button = (name: string) => page.getByRole("button", { name, exact: true });
const region = (name: string) => page.getByRole("region", { name, exact: true });
const quiet = "Two paths. The first one is kept.";

describe("the quiet line over two paths", () => {
  it("says that the first one is kept, and has the goal and the whole summary behind it", async () => {
    using _panel = rememberPanel("hidden");
    await using _screen = await liveExample("two-paths").show();
    await expect.element(page.getByText(quiet)).toBeVisible();
    await button("Read the goal").click();
    const plan = page.getByRole("complementary", { name: "The whole workflow" });
    await expect.element(plan.getByRole("heading", { name: "Goal", exact: true })).toHaveFocus();
    await expect.element(plan.getByRole("heading", { name: "Name and summary" })).toBeVisible();
    expect(plan.element().textContent).not.toContain(quiet);
  });

  it("says on one path what that one does", async () => {
    using _panel = rememberPanel("hidden");
    await using _screen = await liveExample("two-paths").show();
    await button("First path").click();
    await expect.element(page.getByText(quiet)).not.toBeInTheDocument();
    await expect.element(button("Read the goal")).toBeVisible();
  });
});

describe("the bars under two paths", () => {
  it("is one for the new path when the first has ended, with the way to both", async () => {
    using _panel = rememberPanel("hidden");
    await using _screen = await liveExample("two-paths").show();
    const bar = region("New path");
    await expect.element(bar.getByText("New path", { exact: true })).toBeVisible();
    await expect.element(bar.getByRole("button", { name: "Compare paths" })).toBeVisible();
    await expect.element(bar.getByRole("button", { name: "See the receipt" })).toBeVisible();
    expect(region("First path").elements()).toHaveLength(0);
  });

  it("is one for each path at work, both in sight, and one way to compare them", async () => {
    using _panel = rememberPanel("hidden");
    await using _screen = await liveExample("paths-both-work").show();
    for (const name of ["First path", "New path"]) {
      await expect.element(region(name).getByRole("button", { name: "Stop" })).toBeVisible();
    }
    expect(button("Compare paths").elements()).toHaveLength(1);
    const [first, second] = ["First path", "New path"].map((name) =>
      region(name).element().getBoundingClientRect(),
    );
    expect(first!.bottom).toBeLessThanOrEqual(second!.top);
    expect(second!.bottom).toBeLessThanOrEqual(900);
  });

  it("counts for each path only what that one asks", async () => {
    using _panel = rememberPanel("hidden");
    const live = liveExample("paths-both-work");
    const requests: RunView["requests"][number][] = [];
    liveExample("paths-permission").change((run) => {
      requests.push(...run.requests);
      return run;
    });
    live.change((run) => (run.path === "first" ? run : { ...run, requests }));
    await using _screen = await live.show();
    await expect
      .element(region("New path").getByRole("button", { name: "Answer 1" }))
      .toBeVisible();
    expect(
      region("First path")
        .getByRole("button", { name: /^Answer/ })
        .elements(),
    ).toEqual([]);
  });

  it("stay inside a narrow page, and leave room for the drawing", async () => {
    await using _screen = await liveExample("paths-both-work").show({ paths: "both" }, 360, 800);
    await expect.element(region("New path")).toBeInTheDocument();
    const covers = [...document.querySelectorAll("[data-covers]")];
    for (const one of covers) {
      const { left, right } = one.getBoundingClientRect();
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(360);
      expect(one.scrollWidth).toBeLessThanOrEqual(one.clientWidth);
    }
    const stage = card("read").closest(".\\@container")!.getBoundingClientRect();
    const below = region("First path").element().parentElement!.getBoundingClientRect();
    // The line over them says which steps are in sight, and takes a few pixels more than two words.
    expect(below.height).toBeLessThan(stage.height * 0.46);
  });
});

describe("cards that the person moved in the draft", () => {
  const lefts = () =>
    ["plan", "build"].map((id) => Math.round(card(id).offsetLeft - card("read").offsetLeft));

  it("stand there on the first path alone, and in their rows on the new one", async () => {
    let usual: readonly number[] = [];
    {
      await using _screen = await liveExample("two-paths").show();
      await button("New path").click();
      await expect.poll(() => card("build")).not.toBeNull();
      usual = lefts();
    }
    await using _screen = await showMoved("two-paths", { build: { x: 700, y: 0 } });
    await button("First path").click();
    await expect.poll(() => lefts()[1]! - usual[1]!).toBe(700);
    await button("New path").click();
    await expect.poll(lefts).toEqual(usual);
    await button("Both").click();
    await expect.poll(() => document.querySelectorAll("[data-step]").length).toBe(10);
    expect(card("first:build").offsetLeft).toBeLessThan(card("second:build").offsetLeft);
  });
});
