// The page of all schedules: Pause goes to the right server and is said only when it is true, a
// pause leads to what helps, and a computer that is off is not spoken for.
import "../index.css";

import { type Calls, CallsContext, HostContext, type OneSchedule } from "@combraton/web";
import { exampleSchedules } from "@combraton/web/examples/all-schedules.ts";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { SchedulesPage } from "@combraton/web/schedules-page";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { aMoment } from "./liveExample";

const row = (title: string) => page.getByRole("listitem").filter({ hasText: title });
const links = "Look for broken links";

type Props = ComponentProps<typeof SchedulesPage>;

async function open(change: Partial<Props> = {}, width = 1200) {
  await page.viewport(width, 900);
  const props: Props = {
    schedules: exampleSchedules("schedules"),
    away: [],
    isHere: true,
    onOpen: vi.fn<Props["onOpen"]>(),
    onTasks: vi.fn<Props["onTasks"]>(),
    ...change,
  };
  const shown = (now: Props) => (
    <HostContext value={fakeHost(() => undefined)}>
      {/* What the head of the page shows is of another server than each row. */}
      <CallsContext value={callsOf("schedules")}>
        <SchedulesPage {...now} />
      </CallsContext>
    </HostContext>
  );
  const screen = await render(shown(props));
  return Object.assign(screen, {
    props,
    news: (schedules: readonly OneSchedule[]) => screen.rerender(shown({ ...props, schedules })),
  });
}

// Each row has a server of its own, which writes down what it is sent.
function withServers() {
  const sent: string[] = [];
  const schedules = exampleSchedules("schedules").map((one): OneSchedule => {
    const pauseSchedule: Calls["pauseSchedule"] = async ({ workId }) => {
      sent.push(`${one.key} was sent ${workId}`);
      return {};
    };
    return { ...one, calls: { ...callsOf(one.workId), pauseSchedule } };
  });
  return { sent, schedules };
}

describe("the page of all schedules", () => {
  it("has what paused itself on top, then the next to start, and last what the person paused", async () => {
    // The times of the examples follow the real clock, and which comes first changes with it.
    const next = new Map([
      ["schedule-on", "2026-12-30T12:30:00.000Z"],
      ["schedule-waits", "2026-12-31T03:30:00.000Z"],
    ]);
    const schedules = exampleSchedules("schedules").map((one) => ({
      ...one,
      schedule: { ...one.schedule, nextAt: next.get(one.key) ?? null },
    }));
    await using _ = await open({ schedules });
    const titles = page.getByRole("listitem").elements();
    expect(titles.map((one) => one.querySelector("button")?.textContent)).toEqual([
      "Tidy the reports",
      links,
      "Find out why orders arrive twice",
      "Bring the packages up to date",
    ]);
    // Also of a pause by hand it says that the workflow is another one by now.
    await expect
      .element(page.getByText(/^You paused it\. The workflow has changed since your yes: /))
      .toBeVisible();
  });

  it("says that a run needs the person, and not that a time was skipped because of it", async () => {
    const schedules = exampleSchedules("schedules");
    await using screen = await open({ schedules });
    const waits = row("Find out why orders arrive twice");
    const { needs } = schedules.find(({ key }) => key === "schedule-waits")!;
    expect(needs).toMatch(/^Waiting for your answer: /);
    await expect.element(waits.getByText("Needs you")).toBeVisible();
    await expect.element(waits.getByText(needs!)).toBeVisible();
    expect(waits.getByText("Skipped").elements()).toHaveLength(0);
    await screen.news(schedules.map((one) => ({ ...one, needs: null })));
    await expect.element(waits.getByText("Skipped")).toBeVisible();
    expect(waits.getByText("Needs you").elements()).toHaveLength(0);
  });

  it("pauses on the server of the row, and says so only when the news say it", async () => {
    const { sent, schedules } = withServers();
    await using screen = await open({ schedules });
    await row(links)
      .getByRole("button", { name: /^Pause:/ })
      .click();
    await expect.poll(() => sent).toEqual(["schedule-on was sent schedule-on"]);
    await aMoment();
    expect(row(links).getByText("Pausing…").elements()).toHaveLength(1);
    expect(row(links).element().textContent).not.toMatch(/paused/i);
    const paused = { why: "you", text: "You paused it.", at: "2026-12-29T16:00:00.000Z" } as const;
    await screen.news(
      schedules.map((one) =>
        one.key === "schedule-on"
          ? { ...one, schedule: { ...one.schedule, nextAt: null, paused } }
          : one,
      ),
    );
    await expect.element(row(links).getByText("You paused it.")).toBeVisible();
    await expect.element(row(links).getByText("Pausing…")).not.toBeInTheDocument();
  });

  it("says of one whose saved time cannot be read that it starts nothing, and what to press", async () => {
    const schedules = exampleSchedules("schedules").map((one) =>
      one.key === "schedule-on" ? { ...one, schedule: { ...one.schedule, nextAt: null } } : one,
    );
    await using screen = await open({ schedules });
    await expect
      .element(
        row(links).getByText(/^Nobody knows its next time, so nothing starts\. Press “Change”/),
      )
      .toBeVisible();
    // Nothing would be paused by it.
    expect(
      row(links)
        .getByRole("button", { name: /^Pause:/ })
        .elements(),
    ).toHaveLength(0);
    await row(links)
      .getByRole("button", { name: `Change: ${links}` })
      .click();
    expect(screen.props.onOpen).toHaveBeenLastCalledWith("schedule-on", { page: "schedule" });
  });

  it("leads from a name to the tab, and from a pause to the page of the yes", async () => {
    await using screen = await open();
    await page.getByRole("button", { name: links }).click();
    expect(screen.props.onOpen).toHaveBeenLastCalledWith("schedule-on", { whole: "schedule" });
    await page.getByRole("button", { name: /^Read it and switch it on:/ }).click();
    expect(screen.props.onOpen).toHaveBeenLastCalledWith("schedule-paused", { page: "schedule" });
    await page.getByRole("button", { name: /^Switch it on again:/ }).click();
    expect(screen.props.onOpen).toHaveBeenLastCalledWith("schedule-you", { page: "schedule" });
  });

  it("leads from “Run it now” to the question, or to the run that is open", async () => {
    await using screen = await open();
    await row(links)
      .getByRole("button", { name: /^Run it now:/ })
      .click();
    expect(screen.props.onOpen).toHaveBeenLastCalledWith("schedule-on", { page: "again" });
    await page.getByRole("button", { name: /^Go to the open run:/ }).click();
    expect(screen.props.onOpen).toHaveBeenLastCalledWith("schedule-waits", { page: "needsYou" });
    const never = exampleSchedules("schedules").map((one) => ({ ...one, state: "draft" }) as const);
    await screen.news(never);
    await row(links)
      .getByRole("button", { name: /^Run it now:/ })
      .click();
    expect(screen.props.onOpen).toHaveBeenLastCalledWith("schedule-on", { whole: "plan" });
  });

  it("has no two buttons with one name, because a list of buttons shows no rows", async () => {
    await using _ = await open();
    await expect
      .element(page.getByRole("button", { name: `Pause: ${links}`, exact: true }))
      .toHaveTextContent("Pause");
    const buttons = page.getByRole("list", { name: "All schedules" }).getByRole("button");
    const names = buttons.elements().map((one) => one.ariaLabel ?? one.textContent);
    expect(names.length).toBeGreaterThan(4);
    expect(new Set(names).size).toBe(names.length);
  });

  it("names no next time and has no Pause for a computer that is not connected", async () => {
    await using _ = await open({ schedules: exampleSchedules("schedules-computers") });
    await expect.element(row(links).getByText("Not connected")).toBeVisible();
    await expect.element(row(links).getByText("harbour-docs, on the studio Mac")).toBeVisible();
    expect(row(links).element().textContent).not.toMatch(/Next|Pause/);
    await expect.element(page.getByText(/^Each one starts only while its computer/)).toBeVisible();
  });

  it("says that there is none only when every computer has said so", async () => {
    await using none = await open({ schedules: [] });
    await expect.element(page.getByText("No workflow has a schedule.")).toBeVisible();
    await none[Symbol.asyncDispose]();
    await using loading = await open({ schedules: [], isHere: false });
    await expect.element(page.getByText("Loading…")).toBeVisible();
    expect(page.getByText(/No workflow has/).elements()).toHaveLength(0);
    await loading[Symbol.asyncDispose]();
    await using _ = await open({ schedules: [], away: ["laptop"] });
    await expect
      .element(page.getByText("No workflow has a schedule, as far as the app knows."))
      .toBeVisible();
    await expect.element(page.getByText(/^laptop is not connected\./)).toBeVisible();
  });

  it("leads to the tasks that start a single chat", async () => {
    await using screen = await open();
    await page.getByRole("button", { name: "Scheduled tasks" }).click();
    expect(screen.props.onTasks).toHaveBeenCalledOnce();
  });

  it("fits a phone", async () => {
    await using _ = await open({ schedules: exampleSchedules("schedules-computers") }, 390);
    await expect.element(row(links)).toBeVisible();
    for (const one of document.querySelectorAll("li, li button")) {
      expect(one.getBoundingClientRect().right).toBeLessThanOrEqual(390);
    }
  });
});
