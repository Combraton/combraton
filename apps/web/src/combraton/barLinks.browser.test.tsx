// The words of the bar during a run lead to the steps they speak of, as the cards do.
import type { RunView, StepView } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { card } from "./drawnExample";
import { liveExample, rememberPanel } from "./liveExample";

const button = (name: string | RegExp) =>
  page.getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const bar = () => [...document.querySelectorAll<HTMLElement>("main [data-covers]")].at(-1)!;
const links = () =>
  [...bar().querySelectorAll<HTMLElement>("p button")].map((one) => one.textContent);
const link = (words: string) =>
  [...bar().querySelectorAll<HTMLElement>("p button")].find((one) => one.textContent === words)!;
const openCard = () => document.querySelector<HTMLElement>("[data-open]")?.dataset.step;
const panel = () => document.querySelector("aside")?.textContent ?? "";

type Live = ReturnType<typeof liveExample>;
// The run goes on: these steps change, and the run says this.
const goesOn = (live: Live, now: string, steps: Readonly<Record<string, Partial<StepView>>>) =>
  live.change((run): RunView => ({
    ...run,
    now,
    steps: run.steps.map((step) => ({ ...step, ...steps[step.stepId] })),
  }));
const works = { state: "working", chatId: "chat", startedAt: "2026-12-24T10:20:00.000Z" } as const;
const isOver = { state: "done", endedAt: "2026-12-24T10:21:00.000Z" } as const;

describe("the bar of a run", () => {
  it("opens the one agent at work as its card does, and never stops it", async () => {
    const live = liveExample("second-round");
    await using screen = await live.show();
    await button("The tests failed. Codex fixes it, round 2 of 3.").click();
    await expect.poll(openCard).toBe("build");
    const opened = panel();
    await screen.getByRole("button", { name: "Back to the whole workflow" }).click();
    await expect.poll(openCard).toBeUndefined();
    card("build").querySelector("button")!.click();
    await expect.poll(panel).toBe(opened);
    expect(live.sent).toEqual([]);
    // Stop is a button of its own, beside the words.
    expect(link(links()[0]!).closest("p")!.querySelectorAll("button")).toHaveLength(1);
    expect(bar().textContent).toContain("Stop");
  });

  it("names two readers, each with a way of its own", async () => {
    await using _screen = await liveExample("running").show();
    await expect.poll(links).toEqual(["“Read how sending works”", "“Look at sending errors”"]);
    await button("“Look at sending errors”").click();
    await expect.poll(openCard).toBe("errors");
    await button("“Read how sending works”").click();
    await expect.poll(openCard).toBe("read");
  });

  it("says the whole sentence to a screen reader, and hides no button from it", async () => {
    await using _screen = await liveExample("running").show();
    await expect.poll(links).toHaveLength(2);
    const line = bar().querySelector("p")!;
    expect(line.querySelector(".sr-only")?.textContent).toContain(
      "Claude Code and Codex read at the same time.",
    );
    expect(document.querySelectorAll("[aria-hidden='true'] button")).toHaveLength(0);
  });

  it("opens the step of a command at work", async () => {
    const live = liveExample("second-round");
    const now = "The command of “Notification tests” is running.";
    goesOn(live, now, { build: isOver, tests: { ...works, chatId: null, endedAt: null } });
    await using _screen = await live.show();
    await button(now).click();
    await expect.poll(openCard).toBe("tests");
  });

  it("leads to the step that asks, and beside it to the one that goes on", async () => {
    const live = liveExample("question");
    goesOn(live, "Waiting for your answer: how long to try.", {
      errors: { ...works, endedAt: null },
    });
    await using _screen = await live.show();
    await expect
      .poll(links)
      .toEqual(["Waiting for your answer: how long to try.", "“Look at sending errors”"]);
    await expect.element(button("Answer 1")).toBeVisible();
    await button("“Look at sending errors”").click();
    await expect.poll(openCard).toBe("errors");
    await button("Waiting for your answer: how long to try.").click();
    await expect.poll(openCard).toBe("window");
  });

  it("leads to the step at which it is paused, and nowhere when there is none", async () => {
    {
      await using _screen = await liveExample("failed").show();
      await button("“Notification tests” failed.").click();
      await expect.poll(openCard).toBe("tests");
    }
    await using _screen = await liveExample("prepare-failed").show();
    await expect.poll(() => bar().textContent).toContain("Paused");
    expect(links()).toEqual([]);
  });
});

describe("with the keyboard", () => {
  it("Tab and Enter open the step, and Escape leads to its card, as from the card itself", async () => {
    await using _screen = await liveExample("running").show();
    await expect.poll(links).toHaveLength(2);
    link("“Read how sending works”").focus();
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement?.textContent).toBe("“Look at sending errors”");
    await userEvent.keyboard("{Enter}");
    await expect.poll(openCard).toBe("errors");
    await userEvent.keyboard("{Escape}");
    await expect.poll(openCard).toBeUndefined();
    expect(document.activeElement).toBe(card("errors").querySelector("button"));
  });

  it("falls back to the bar when another step begins, and Enter opens nothing", async () => {
    const live = liveExample("second-round");
    await using _screen = await live.show();
    await expect.poll(links).toHaveLength(1);
    link(links()[0]!).focus();
    const now = "Claude Code is reviewing the work.";
    goesOn(live, now, { build: isOver, review: { ...works, endedAt: null } });
    await expect.poll(links).toEqual([now]);
    await expect.poll(() => document.activeElement).toBe(bar());
    await userEvent.keyboard("{Enter}");
    expect(openCard()).toBeUndefined();
  });

  it("stays on the link of a step that goes on while its sentence changes", async () => {
    const live = liveExample("second-round");
    await using _screen = await live.show();
    await expect.poll(links).toHaveLength(1);
    link(links()[0]!).focus();
    goesOn(live, "Codex works on it again.", {});
    await expect.poll(links).toEqual(["Codex works on it again."]);
    expect(document.activeElement?.textContent).toBe("Codex works on it again.");
  });
});

it("each bar of two paths opens the step of its own path, and both stay", async () => {
  using _panel = rememberPanel("hidden");
  await using _screen = await liveExample("paths-both-work").show();
  for (const [name, path] of [
    ["New path", "second"],
    ["First path", "first"],
  ] as const) {
    const region = page.getByRole("region", { name, exact: true });
    await expect.element(region).toBeVisible();
    region.element().querySelector<HTMLElement>("p button")!.click();
    await expect.poll(openCard).toMatch(new RegExp(`^${path}:`));
    await expect.poll(panel).toContain(name);
  }
});
