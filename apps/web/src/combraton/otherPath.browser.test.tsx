// What goes on where the drawing cannot say it: on the path that is not on the screen, and behind the
// page of the whole workflow. Both are told, with Stop one press away.
import type { RunView } from "@combraton/drawing/views";
import { connectionLost } from "@combraton/web";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { largeLetters } from "./clearSight";
import { aMoment, liveExample, rememberPanel } from "./liveExample";

const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
const foot = page.getByRole("region", { name: "This run" });
const plan = page.getByRole("complementary", { name: "The whole workflow" });
const [firstRun, newRun] = ["paths-both-work-run-1", "paths-both-work-run-2"];

const requestsOf = (name: string) => {
  const found: RunView["requests"][number][] = [];
  liveExample(name).change((run) => {
    found.push(...run.requests);
    return run;
  });
  return found;
};

/** Two paths at work, where a change can be made to one of them. */
function twoAtWork(path: "first" | "second", change: Partial<RunView>) {
  const live = liveExample("paths-both-work");
  live.change((run) => (run.path === path ? { ...run, ...change } : run));
  return live;
}

describe("the path that is not on the screen", () => {
  it.each([1152, 640])("is told in the bar of the other one, at %i wide", async (width) => {
    using _panel = rememberPanel("hidden");
    const live = liveExample("paths-both-work");
    await using _screen = await live.show({ runId: newRun, paths: "one" }, width);
    const told = button("The first path is working");
    await expect.element(told).toBeInViewport({ ratio: 1 });
    await told.click();
    await expect.element(button("The new path is working")).toBeInViewport({ ratio: 1 });
    await button("Stop").click();
    await expect.poll(() => live.sent.length).toBe(1);
    expect(live.sent[0]).toEqual({
      call: "stopStep",
      input: { runId: firstRun, stepId: "build" },
    });
  });

  it("is told in the line under a panel that covers the bar", async () => {
    const live = twoAtWork("first", { requests: requestsOf("paths-permission") });
    await using _screen = await live.show({ whole: "plan" }, 640);
    await expect.element(plan).toBeVisible();
    await expect.element(foot.getByRole("button", { name: "Stop" })).toBeVisible();
    await foot.getByRole("button", { name: "The first path asks you" }).click();
    await expect.element(plan).not.toBeInTheDocument();
    await expect.element(button(/^Answer \d$/)).toBeVisible();
    await expect.element(button("The new path is working")).toBeVisible();
  });

  it("leaves Stop in sight under a panel with letters twice as large", async () => {
    document.documentElement.style.fontSize = "200%";
    try {
      await using _screen = await liveExample("paths-both-work").show({ whole: "plan" }, 360, 740);
      await expect.element(foot.getByRole("button", { name: "Stop" })).toBeInViewport({ ratio: 1 });
      await expect
        .element(foot.getByRole("button", { name: "The first path is working" }))
        .toBeInViewport({ ratio: 1 });
      const line = foot.element();
      expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth);
      // What stands behind the panel is higher than its room, and is cut there. It covered this line.
      const behind = document.querySelector("main")!;
      expect(behind.scrollHeight).toBeGreaterThan(behind.clientHeight);
      expect(getComputedStyle(behind).overflowY).toBe("hidden");
    } finally {
      document.documentElement.style.fontSize = "";
    }
  });

  it("leaves room for the panel and the line below it with large letters and no connection", async () => {
    using _letters = largeLetters();
    const live = liveExample("running", (base) => ({
      watchWork: (input, onUpdate, onProblem) => {
        const end = base.watchWork(input, onUpdate, onProblem);
        onProblem(connectionLost());
        return end;
      },
    }));
    await using _screen = await live.show({ whole: "plan" }, 360, 640);
    await expect.element(page.getByRole("alert")).toBeInTheDocument();
    await expect.element(foot.getByRole("button", { name: "Stop" })).toBeInViewport({ ratio: 1 });
    // One line of it, and it scrolls. Before it had no height at all.
    expect(plan.element().getBoundingClientRect().height).toBeGreaterThan(40);
    expect(foot.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(641);
  });

  it("is told under the panel also when the one on the screen has ended", async () => {
    const live = twoAtWork("second", { state: "done", endedAt: "2026-12-24T11:00:00.000Z" });
    await using _screen = await live.show({ whole: "plan" }, 640);
    await expect
      .element(foot.getByRole("button", { name: "The first path is working" }))
      .toBeInViewport({ ratio: 1 });
  });

  it("is told beside the receipt of the one that has ended", async () => {
    using _panel = rememberPanel("hidden");
    const live = twoAtWork("second", { state: "done", endedAt: "2026-12-24T11:00:00.000Z" });
    await using _screen = await live.show({ runId: newRun, paths: "one" });
    await expect.element(button("See the receipt")).toBeVisible();
    await expect.element(button("The first path is working")).toBeVisible();
  });

  it("is said to be paused, and is not told while both are on the screen or after its end", async () => {
    using _panel = rememberPanel("hidden");
    const told = page.getByRole("button", { name: /^The (first|new) path / });
    {
      const [pause] = pausesOf("paths-failed");
      const live = twoAtWork("first", { state: "paused", pause: pause! });
      await using _screen = await live.show({ runId: newRun, paths: "one" });
      await expect.element(told).toHaveTextContent("The first path is paused");
    }
    {
      await using _screen = await liveExample("paths-both-work").show({ paths: "both" });
      await expect.element(page.getByRole("region", { name: "First path" })).toBeVisible();
      expect(told.elements()).toHaveLength(0);
    }
    const live = twoAtWork("first", { state: "ended", endedAt: "2026-12-24T11:00:00.000Z" });
    await using _screen = await live.show({ runId: newRun, paths: "one" });
    await expect.element(button("Stop")).toBeVisible();
    expect(told.elements()).toHaveLength(0);
  });
});

const pausesOf = (name: string) => {
  const found: RunView["pause"][] = [];
  liveExample(name).change((run) => {
    if (run.pause !== null) found.push(run.pause);
    return run;
  });
  return found;
};

describe("the page of the whole workflow", () => {
  it.each([1152, 390])("has Stop and what works at its lower edge, at %i wide", async (width) => {
    const live = liveExample("running");
    await using _screen = await live.show({ page: "workflow" }, width);
    await expect.element(foot).toBeInViewport({ ratio: 1 });
    const { bottom } = foot.element().getBoundingClientRect();
    expect(Math.round(bottom)).toBe(900);
    await foot.getByRole("button", { name: "Stop" }).click();
    await expect.poll(() => live.sent.map(({ call }) => call)).toContain("stopStep");
  });

  it("leads to what waits", async () => {
    await using _screen = await liveExample("question").show({ page: "workflow" });
    await foot.getByRole("button").first().click();
    await expect.element(page.getByRole("complementary")).toMatchTextContent(/Needs you/);
    expect(document.querySelectorAll("[data-step]").length).toBeGreaterThan(0);
  });

  it("tells the other path too", async () => {
    await using _screen = await liveExample("paths-both-work").show({ page: "workflow" });
    await foot.getByRole("button", { name: "The first path is working" }).click();
    await expect.element(button("The new path is working")).toBeVisible();
    await expect.element(button("Stop")).toBeVisible();
    // The page went, and the keyboard is on the drawing.
    await expect.poll(() => document.activeElement?.closest("[data-step]") ?? null).not.toBeNull();
  });

  it("has no such line for a draft, nor after the end", async () => {
    for (const name of ["draft", "done"]) {
      await using _screen = await liveExample(name).show({ page: "workflow" });
      await expect
        .element(page.getByRole("heading", { name: "The chats of its steps" }))
        .toBeVisible();
      await aMoment();
      expect(foot.elements()).toHaveLength(0);
    }
  });

  it("says that nothing has run only where that is so", async () => {
    const nothing = page.getByText("Nothing has run yet.", { exact: false });
    {
      await using _screen = await liveExample("draft").show({ page: "workflow" });
      await expect.element(nothing).toBeVisible();
    }
    for (const [name, words] of [
      ["running", "No agent has a chat yet. The chat of each one stands here once it begins."],
      ["done", "No agent has a chat in this run."],
    ] as const) {
      const live = liveExample(name);
      const without = (step: RunView["steps"][number]) => ({ ...step, chatId: null });
      live.change((run) => ({ ...run, steps: run.steps.map(without) }));
      await using _screen = await live.show({ page: "workflow" });
      await expect.element(page.getByText(words)).toBeVisible();
      expect(nothing.elements()).toHaveLength(0);
    }
  });
});
