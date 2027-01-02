// Schedules in the sidebar: the line with their number, and the words below a work that rests.
import "../index.css";

import type { DueTime, ScheduleView } from "@combraton/drawing/views";
import { scheduleOn } from "@combraton/web/examples/schedules.ts";
import { describe, expect, it } from "vite-plus/test";

import * as example from "./sidebarExample";
import { openSidebar, rowOf, type SidebarScreen } from "./sidebarScreen";

const paused: ScheduleView = {
  ...scheduleOn,
  nextAt: null,
  paused: {
    why: "drawingChanged",
    text: "The drawing is not the one that you agreed to.",
    at: "2026-12-25T10:00:00.000Z",
  },
};
const dueAt = "2026-12-25T03:30:00.000Z";
const lastWas = (state: DueTime["state"], text: string): ScheduleView => ({
  ...scheduleOn,
  lastTimes: [{ dueAt, since: dueAt, count: 1, state, text, run: null }],
});

const line = (screen: SidebarScreen) => screen.getByRole("button", { name: /^Schedules/ });
const said = (screen: SidebarScreen, title: string) =>
  rowOf(screen, title).element().textContent ?? "";

const rests = example.work("links", "Look for broken links", 60, {
  state: "done",
  stepsDone: 7,
  schedule: scheduleOn,
});
const stands = example.work("tidy", "Tidy the reports", 90, { state: "done", schedule: paused });
const goesOn = example.work("orders", "Find out why orders arrive twice", 5, {
  schedule: scheduleOn,
});
const asks = example.work("asks-too", "Bring the packages up to date", 7, {
  state: "needsYou",
  requests: 1,
  schedule: scheduleOn,
});

describe("schedules in the sidebar", () => {
  it("have a line with their number, which leads to their page and is marked there", async () => {
    await using screen = await openSidebar([], [...example.placedWork, rests, stands]);
    await expect.element(line(screen)).toHaveTextContent("Schedules2");
    await expect.element(line(screen)).not.toHaveAttribute("aria-current");
    await line(screen).click();
    await expect.poll(() => screen.placeNow()).toBe("/schedules");
    await expect.element(line(screen)).toHaveAttribute("aria-current", "page");
  });

  it("have no line without one, except on their own page", async () => {
    await using screen = await openSidebar();
    await expect.element(rowOf(screen, "Retry failed")).toBeVisible();
    await expect.element(line(screen)).not.toBeInTheDocument();
    await screen.goTo("/schedules");
    await expect.element(line(screen)).toHaveTextContent("Schedules0");
  });

  it("say below a work that rests when it starts next, or why it does not", async () => {
    await using screen = await openSidebar([], [rests, stands]);
    await expect.element(rowOf(screen, "Look for")).toBeVisible();
    expect(said(screen, "Look for")).toMatch(/Next: (today|tomorrow|\w+), /);
    expect(said(screen, "Look for")).not.toMatch(/Finished|steps/);
    expect(said(screen, "Tidy")).toMatch(/Paused, the drawing changed/);
  });

  it("say first what did not go well the last time, and then the next time", async () => {
    const work = (id: string, title: string, change: Parameters<typeof example.work>[3]) =>
      example.work(id, title, 60, { state: "done", ...change });
    const refused = lastWas("refused", "Codex could not work: not signed in.");
    await using screen = await openSidebar(
      [],
      [
        work("cut", "Ended at its limit", { state: "ended", schedule: scheduleOn }),
        work("no", "Codex was signed out", { schedule: refused }),
        work("slept", "The Mac slept", { schedule: lastWas("missed", "This computer slept.") }),
      ],
    );
    await expect.element(rowOf(screen, "Ended at")).toBeVisible();
    expect(said(screen, "Ended at")).toMatch(/limit.*Ended.*Next: /);
    expect(said(screen, "Codex was")).toMatch(/Did not start.*Next: /);
    expect(said(screen, "The Mac")).toMatch(/Missed.*Next: /);
  });

  it("say nothing there while the work goes on or needs the person", async () => {
    await using screen = await openSidebar([], [goesOn, asks]);
    await expect.element(rowOf(screen, "Find out")).toBeVisible();
    expect(said(screen, "Find out")).toMatch(/Working·3 of 7 steps/);
    expect(said(screen, "Bring")).toMatch(/Needs you/);
    expect(said(screen, "Find out") + said(screen, "Bring")).not.toMatch(/Next/);
  });
});
