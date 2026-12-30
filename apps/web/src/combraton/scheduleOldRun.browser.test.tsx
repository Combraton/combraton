// A last time whose run is not the newest one any more: "Open" leads to that old run, as the list of all
// runs does, and the tab "Schedule" still speaks of the run of now.
import type { DueTime, RunState } from "@combraton/drawing/views";
import { scheduleOn } from "@combraton/web/examples/schedules.ts";
import { expect, it } from "vite-plus/test";

import { liveExample } from "./liveExample";
import { oldLine, saysOld, workflow } from "./runsExample";

const started = (number: number, day: number, state: RunState): DueTime => ({
  dueAt: `2026-12-${day}T09:00:00.000Z`,
  since: `2026-12-${day}T09:00:00.000Z`,
  count: 1,
  state: "started",
  text: "It started in time.",
  run: { runId: `runs-run-${number}`, number, state },
});

const line = (number: number) =>
  workflow.getByRole("listitem").filter({ hasText: `Run ${number}. It started in time.` });

/** Work that ran five times, of which the schedule started two old ones. */
function open({ isFolderRemoved = false } = {}) {
  const example = liveExample("runs", (base) => ({
    showRun: async (input) => {
      const { runs } = await base.showRun(input);
      return { runs: runs.map((run) => (isFolderRemoved ? { ...run, folderRemoved: true } : run)) };
    },
  }));
  const lastTimes = [started(3, 23, "ended"), started(1, 18, "done")];
  example.changeWork((work) => ({ ...work, schedule: { ...scheduleOn, lastTimes } }));
  return example;
}

it("opens the old run of a last time, and the schedule still knows the run of now", async () => {
  await using _screen = await open().show({ whole: "schedule" });
  await line(3).getByRole("button", { name: "Open" }).click();
  await saysOld(3);
  await expect
    .element(workflow.getByRole("tab", { name: "Result" }))
    .toHaveAttribute("aria-selected", "true");
  await workflow.getByRole("tab", { name: "Schedule" }).click();
  await expect.element(oldLine).toBeVisible();
  // Run 5 is at work, although the page shows run 3.
  const waits = "It starts only if the open run is over by then.";
  await expect.element(workflow.getByText(waits, { exact: false })).toBeVisible();
  await workflow.getByRole("button", { name: "Go to the open run" }).click();
  await expect.element(oldLine).not.toBeInTheDocument();
});

it("opens it also when the person has removed its folder", async () => {
  await using _screen = await open({ isFolderRemoved: true }).show({ whole: "schedule" });
  await line(1).getByRole("button", { name: "Open" }).click();
  await saysOld(1);
  await expect.element(workflow.getByRole("tab", { name: "Result" })).toBeVisible();
});
