// "Next: ..." is a promise. No page makes it for a time that is over, or while it hears nothing of the
// server: nobody there knows then whether the schedule still stands.
import { connectionLost } from "@combraton/web";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { rememberPanel } from "./liveExample";
import { nextMorning, scheduleExample, tuesday } from "./scheduleExample";

const next = page.getByText(/Next: /);

/** A work with a schedule that is on, whose connection the test can cut. */
function open() {
  const watches: (() => void)[] = [];
  const example = scheduleExample({
    name: "schedule-on",
    calls: (base) => ({
      watchWork: (input, onUpdate, onProblem) => {
        watches.push(() => onProblem(connectionLost()));
        return base.watchWork(input, onUpdate, onProblem);
      },
    }),
  });
  example.isKnown();
  return { example, lose: () => watches.at(-1)?.() };
}

it.each([
  ["the tab", { whole: "schedule" }, "shown"],
  ["the Plan", { whole: "plan" }, "shown"],
  ["the line over the drawing", {}, "hidden"],
] as const)("%s names a next time only while it can know it", async (_place, place, panel) => {
  using _time = tuesday();
  using _panel = panel === "hidden" ? rememberPanel(panel) : undefined;
  const { example, lose } = open();
  await using _screen = await example.show(place);
  await expect.element(next).toBeVisible();
  // It is over, and the server has not said yet what became of it.
  example.isKnown({ nextAt: "2026-12-29T15:59:00.000Z" });
  await expect.element(next).not.toBeInTheDocument();
  example.isKnown({ nextAt: nextMorning });
  await expect.element(next).toBeVisible();
  lose();
  await expect.element(next).not.toBeInTheDocument();
  // When it starts was agreed, and that stays.
  await expect.element(page.getByText(/^Every weekday at 09:00/).first()).toBeVisible();
});
