// To switch a schedule on is a yes to commands that later run without the person. So all of it stands on
// the page, it counts only once it was read, and exactly what was read goes to the server.
import { CallError } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { ends, isClear } from "./clearSight";
import { aSecond, goesBy } from "./oneCommand";
import { panel, pressSwitch, scheduleExample, switchOn, tall, tuesday } from "./scheduleExample";

const readFirst = panel.getByText("Read all of this first. Then press again.");
const text = (name: string) =>
  document.querySelector<HTMLElement>(`[data-agreed="${name}"] :is(code, [data-words])`);
const isInSight = (name: string) => () => {
  const found = text(name);
  return found !== null && ends(found).every((one) => isClear(one, found));
};
const long = `npm test && echo ${"and so on ".repeat(20)}the end`;

/** Opens the page and waits until the server has answered. */
async function open(example: ReturnType<typeof scheduleExample>, height = tall, width?: number) {
  const screen = await example.show({ page: "schedule" }, width, height);
  await expect.element(switchOn).toBeEnabled();
  return screen;
}

describe("the page", () => {
  it("shows all that the person says yes to, and nothing of it is cut", async () => {
    using _time = tuesday();
    const example = scheduleExample();
    const goal = "Look for broken links.\n\nMend  only those of the shop.";
    const { folder } = example.would({
      goal,
      commands: [
        { stepId: null, command: "npm ci" },
        { stepId: "tests", command: long },
      ],
      copyFiles: [".env", "config/local.json"],
    });
    await using _screen = await open(example);
    expect(text("prepare")?.textContent).toBe("npm ci");
    expect(text("step:tests")?.textContent).toBe(long);
    expect(text("goal")?.textContent).toBe(goal);
    expect(text("folder")?.textContent).toBe(folder);
    expect(text("files")?.textContent).toBe(".env\nconfig/local.json");
    for (const name of ["prepare", "step:tests", "goal", "folder", "files", "sentence"]) {
      expect(isInSight(name)(), name).toBe(true);
    }
    await expect.element(panel.getByText("Some may hold passwords or keys.")).toBeVisible();
    await expect
      .element(panel.getByText(/^A step without a model of its own takes the usual model/))
      .toBeVisible();
  });

  it("sends exactly what stood there, and asks the server for nothing at the press", async () => {
    using _time = tuesday();
    const example = scheduleExample();
    await using _screen = await open(example);
    const agree = example.would({});
    aSecond();
    const { length } = example.asked;
    // The server would run something else by now, and nobody has told the page.
    example.would({ commands: [{ stepId: null, command: "rm -rf reports" }] });
    await pressSwitch();
    await expect.poll(() => example.saved).toHaveLength(1);
    expect(example.asked).toHaveLength(length);
    expect(example.saved[0]).toEqual({
      workId: "schedule",
      times: { kind: "days", at: "09:00", weekdays: [1, 2, 3, 4, 5] },
      minutes: 60,
      agree,
    });
  });
});

describe("two presses, one right after the other", () => {
  it.each([0, 150, 400])("switch nothing on: %i ms apart", async (gap) => {
    using _time = tuesday();
    const example = scheduleExample();
    await using _screen = await open(example);
    await pressSwitch();
    await expect.element(readFirst).toBeVisible();
    goesBy(gap);
    await pressSwitch();
    await expect.element(readFirst).toBeVisible();
    expect(example.saved).toHaveLength(0);
    // Once there was time to read it, one more press is enough.
    aSecond();
    await pressSwitch();
    await expect.poll(() => example.saved).toHaveLength(1);
  });

  it("are no yes either where the workflow has no command at all", async () => {
    using _time = tuesday();
    const example = scheduleExample();
    example.would({ commands: [], copyFiles: [] });
    await using _screen = await open(example);
    await expect.element(panel.getByText("No step of it is a command.")).toBeVisible();
    await switchOn.dblClick();
    await expect.element(readFirst).toBeVisible();
    expect(example.saved).toHaveLength(0);
  });

  it("lead to what is out of sight, one after the other", async () => {
    using _time = tuesday();
    const example = scheduleExample();
    await using _screen = await open(example, 844, 390);
    expect(isInSight("sentence")()).toBe(false);
    for (let presses = 0; presses < 12 && example.saved.length === 0; presses += 1) {
      aSecond();
      const isRead = switchOn.element().getAttribute("data-starts") === "true";
      // Nothing is sent before the last of it was in sight.
      if (isRead) expect(isInSight("sentence")()).toBe(true);
      await pressSwitch();
      if (isRead) await expect.poll(() => example.saved).toHaveLength(1);
    }
    expect(example.saved).toHaveLength(1);
  });
});

describe("what changes under the eyes of the person", () => {
  it("is to be read anew when a command changes right before the press", async () => {
    using _time = tuesday();
    const example = scheduleExample();
    await using _screen = await open(example);
    aSecond();
    await expect.element(switchOn).toHaveAttribute("data-starts", "true");
    const commands = [{ stepId: "tests", command: "rm -rf reports" }];
    const agree = example.draw({ commands });
    await expect.poll(() => text("step:tests")?.textContent).toBe("rm -rf reports");
    await expect.element(switchOn).toBeEnabled();
    goesBy(30);
    await pressSwitch();
    await expect.element(readFirst).toBeVisible();
    expect(example.saved).toHaveLength(0);
    aSecond();
    await pressSwitch();
    await expect.poll(() => example.saved.map((one) => one.agree)).toEqual([agree]);
  });

  it("is said also when the drawing changed and no command did", async () => {
    using _time = tuesday();
    const example = scheduleExample();
    await using _screen = await open(example);
    aSecond();
    example.draw({});
    await expect
      .element(panel.getByText(/^The drawing was changed while this page was open/))
      .toBeVisible();
    await expect.element(switchOn).toBeEnabled();
    await pressSwitch();
    await expect.element(readFirst).toBeVisible();
    expect(example.saved).toHaveLength(0);
  });

  it("is shown after a refusal, with what is not the same, and only that is read again", async () => {
    using _time = tuesday();
    const example = scheduleExample();
    await using _screen = await open(example);
    aSecond();
    const agree = example.would({
      commands: [
        { stepId: "tests", command: "npm test -- all" },
        { stepId: "lint", command: "npm run lint" },
      ],
    });
    example.refuse(
      new CallError({
        reason: "notNow",
        message: "A command has changed since you read it, so nothing was switched on.",
        nextAction: "Read it again, then switch the schedule on.",
      }),
    );
    await pressSwitch();
    await expect.element(panel.getByText(/so nothing was switched on\.$/)).toBeVisible();
    await expect.poll(() => text("step:tests")?.textContent).toBe("npm test -- all");
    const entry = (name: string) => document.querySelector(`[data-agreed="${name}"]`)?.textContent;
    expect(entry("step:tests")).toContain("Changed");
    expect(entry("step:lint")).toContain("New");
    expect(entry("goal")).not.toContain("Changed");
    await expect.element(panel.getByText("This one does not run any more:")).toBeVisible();
    example.refuse(null);
    await expect.element(switchOn).toBeEnabled();
    await pressSwitch();
    await expect.element(readFirst).toBeVisible();
    expect(example.saved).toHaveLength(0);
    aSecond();
    await pressSwitch();
    await expect.poll(() => example.saved.map((one) => one.agree)).toEqual([agree]);
  });

  it("is the sentence with the times too: another time is read before it counts", async () => {
    using _time = tuesday();
    const example = scheduleExample();
    await using _screen = await open(example);
    aSecond();
    await panel.getByLabelText("Starts at").fill("10:15");
    await expect.element(panel.getByText(/^Every weekday at 10:15, while/)).toBeVisible();
    await expect.element(switchOn).toBeEnabled();
    aSecond();
    await pressSwitch();
    await expect.poll(() => example.saved[0]?.times).toMatchObject({ at: "10:15" });
  });
});

it("a press that is on its way is not sent twice, and the page stays until the work has it", async () => {
  using _time = tuesday();
  const example = scheduleExample();
  await using _screen = await open(example);
  aSecond();
  await pressSwitch();
  await expect.poll(() => example.saved).toHaveLength(1);
  await expect.element(panel.getByText("Waiting for Combraton to switch it on…")).toBeVisible();
  // The test tool would wait until the button is on again.
  (switchOn.element() as HTMLElement).click();
  expect(example.saved).toHaveLength(1);
  example.isKnown();
  // Then it leads to where the schedule stands with its Pause.
  const whole = page.getByRole("complementary", { name: "The whole workflow" });
  await expect.element(whole.getByRole("tab", { name: "Schedule" })).toHaveFocus();
  await expect.element(whole.getByText(/^Next: tomorrow, 09:00/)).toBeVisible();
  await expect.element(whole.getByRole("button", { name: "Pause" })).toBeVisible();
});
