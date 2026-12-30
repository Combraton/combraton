// The line over the drawing of a work with a schedule: it says when it starts and leads to its tab.
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { rememberPanel } from "./liveExample";
import { nextMorning, scheduleExample, tuesday } from "./scheduleExample";

const whole = page.getByRole("complementary", { name: "The whole workflow" });
const tab = whole.getByRole("tab", { name: "Schedule" });
const link = page.getByRole("button", { name: /^Every weekday at 09:00/ });

const paused = {
  why: "drawingChanged",
  text: "“Build” is new.",
  at: "2026-12-29T15:00:00.000Z",
} as const;

it("says when it starts, with the next time where no panel says it, and leads to the tab", async () => {
  using _time = tuesday();
  using _panel = rememberPanel("hidden");
  const example = scheduleExample({ name: "schedule-on" });
  example.isKnown();
  await using _screen = await example.show();
  await expect.element(page.getByText("Next: tomorrow", { exact: true })).toBeVisible();
  example.isKnown({ nextAt: null, paused });
  await expect.element(link).toHaveTextContent("Every weekday at 09:00, paused");
  expect(page.getByText(/^Next: /).elements()).toHaveLength(0);
  await link.click();
  await expect.element(tab).toHaveFocus();
});

it("is not there without a schedule, and neither is the tab", async () => {
  await using _screen = await scheduleExample({ name: "schedule" }).show({ whole: "plan" });
  await expect.element(whole.getByRole("tab", { name: "Plan" })).toBeVisible();
  expect(tab.elements()).toHaveLength(0);
  expect(link.elements()).toHaveLength(0);
});

it("does not make the page of a phone wider, and still says that it is paused", async () => {
  using _time = tuesday();
  const example = scheduleExample({ name: "schedule-on" });
  const times = { kind: "days", at: "07:30", weekdays: [1, 2, 3, 4, 6] } as const;
  example.isKnown({ times, nextAt: nextMorning });
  await using _screen = await example.show({}, 390, 844);
  const long = page.getByRole("button", { name: /^Every Monday, Tuesday/ });
  await expect.element(long).toBeVisible();
  example.isKnown({ times, nextAt: null, paused });
  const word = page.getByText(", paused", { exact: true });
  await expect.element(word).toBeVisible();
  const goal = page.getByRole("button", { name: "Read the goal" });
  for (const one of [...long.elements(), ...word.elements(), ...goal.elements()]) {
    expect(one.getBoundingClientRect().right).toBeLessThanOrEqual(390);
  }
});
