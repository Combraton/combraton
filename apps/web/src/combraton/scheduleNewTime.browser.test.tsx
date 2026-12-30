// Another time in the fields is another thing to say yes to: the sentence with it is read before a press
// counts, and there is no press before the server has said what would run and when.
import { expect, it } from "vite-plus/test";

import { aSecond } from "./oneCommand";
import { panel, pressSwitch, scheduleExample, switchOn, tall, tuesday } from "./scheduleExample";

const at = panel.getByLabelText("Starts at");
const sentence = panel.getByText(/^Every weekday at 10:15, while/);

it("a press right after another time saves nothing, because nobody can have read it", async () => {
  using _time = tuesday();
  const example = scheduleExample();
  await using _screen = await example.show({ page: "schedule" }, undefined, tall);
  await expect.element(switchOn).toBeEnabled();
  aSecond();
  await expect.element(switchOn).toHaveAttribute("data-starts", "true");
  await at.fill("10:15");
  await expect.element(sentence).toBeVisible();
  await expect.element(switchOn).toBeEnabled();
  await pressSwitch();
  await expect.element(panel.getByText("Read all of this first. Then press again.")).toBeVisible();
  expect(example.saved).toHaveLength(0);
  aSecond();
  await pressSwitch();
  await expect.poll(() => example.saved[0]?.times).toMatchObject({ at: "10:15" });
});

it("the button is off until the server has answered for another time", async () => {
  using _time = tuesday();
  let answer = () => {};
  const isAnswered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const example = scheduleExample({
    calls: ({ toSchedule }) => ({
      toSchedule: async (input) => {
        if (input.times.kind === "days" && input.times.at === "10:15") await isAnswered;
        return toSchedule(input);
      },
    }),
  });
  await using _screen = await example.show({ page: "schedule" }, undefined, tall);
  await expect.element(switchOn).toBeEnabled();
  await at.fill("10:15");
  await expect.element(sentence).toBeVisible();
  aSecond();
  // All that stands there was read, but it is what the server said of the time before.
  await expect.element(switchOn).toBeDisabled();
  await expect.element(panel.getByText("Looking up what it would run and when…")).toBeVisible();
  answer();
  await expect.element(switchOn).toBeEnabled();
});
