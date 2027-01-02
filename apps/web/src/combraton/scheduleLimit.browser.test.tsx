// A run keeps the limit that it began with. So wherever a page names the limit of the open run, it is
// the one that the server says, and not the one of the schedule.
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { panel, scheduleExample, switchOn } from "./scheduleExample";

const card = page.getByRole("region", { name: "This schedule" });
const question = page.getByRole("dialog");
const minutes = panel.getByLabelText("Stop after so many minutes");
const own = "The run that is open now keeps its own limit: it is ended after 5 minutes of work.";

/** A schedule with 60 minutes, whose open run began with this limit. */
const withOpenRun = (openRunMinutes?: number) => {
  const example = scheduleExample({ name: "schedule-waits" });
  example.changeWork(({ schedule, ...work }) => ({
    ...work,
    ...(schedule && {
      schedule: { ...schedule, ...(openRunMinutes !== undefined && { openRunMinutes }) },
    }),
  }));
  return example;
};

describe("the limit of the open run", () => {
  it("stands on the tab beside that of the schedule, when it is another one", async () => {
    const example = withOpenRun(5);
    await using _screen = await example.show({ whole: "schedule" });
    const words = `A run that it starts is ended after 60 minutes of work. ${own}`;
    await expect.element(card.getByText(words, { exact: false })).toBeVisible();
    example.changeWork(({ schedule, ...work }) => ({
      ...work,
      ...(schedule && { schedule: { ...schedule, openRunMinutes: 60 } }),
    }));
    await expect.element(card.getByText(own, { exact: false })).not.toBeInTheDocument();
  });

  it.each([
    [5, /goes on, and still ends after 5 minutes of work\.$/],
    // An older server says that the schedule started it, and not with which limit.
    [undefined, /goes on, and still ends at its limit\.$/],
  ] as const)("is told before the schedule is removed: %s", async (openRunMinutes, words) => {
    await using _screen = await withOpenRun(openRunMinutes).show({ whole: "schedule" });
    await card.getByRole("button", { name: "Remove" }).click();
    await expect.element(question.getByText(words)).toBeVisible();
  });

  it("does not follow another limit, and who lowers it reads how to end the run", async () => {
    await using _screen = await withOpenRun(60).show({ page: "schedule" });
    await expect.element(switchOn).toBeEnabled();
    expect(panel.getByText(/^This holds from/).elements()).toHaveLength(0);
    const later =
      "This holds from the next run on. The run that is open now keeps its own limit: it is ended after 60 minutes of work.";
    const howToEnd = "To end it sooner, press “Stop” on it, and then “End the run”.";
    await minutes.fill("5");
    await expect.element(panel.getByText(`${later} ${howToEnd}`, { exact: true })).toBeVisible();
    await minutes.fill("90");
    await expect.element(panel.getByText(later, { exact: true })).toBeVisible();
    // The same limit as the open run has: there is nothing to say.
    await minutes.fill("60");
    await expect.element(panel.getByText(/^This holds from/)).not.toBeInTheDocument();
  });
});
