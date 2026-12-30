// A copy with a new goal is a draft like any other: it can get a schedule of its own. A yes to it is a yes
// to the goal too, so it waits while another goal is typed and the server does not have it yet.
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { aSecond } from "./oneCommand";
import { panel, pressSwitch, scheduleExample, switchOn, tall, tuesday } from "./scheduleExample";

const plan = page.getByRole("complementary", { name: "The whole workflow" });
const waits = "Your new goal is not saved yet. Save it in the Plan, or cancel it.";

it("the yes to a schedule waits for a goal that is typed and not saved", async () => {
  using _time = tuesday();
  const example = scheduleExample({ name: "copy" });
  await using _screen = await example.show({ whole: "plan" }, undefined, tall);
  await expect
    .element(plan.getByText("None. This work runs only when you press Run."))
    .toBeVisible();
  await plan.getByRole("button", { name: "Change the goal" }).click();
  await plan.getByRole("textbox", { name: "The goal" }).fill("Another goal.");
  await plan.getByRole("button", { name: "Make a schedule" }).click();
  await expect.element(panel.getByText(waits, { exact: true })).toBeVisible();
  aSecond();
  await expect.element(switchOn).toBeDisabled();

  await panel.getByRole("button", { name: "Back to Plan" }).click();
  await plan.getByRole("button", { name: "Cancel" }).click();
  await plan.getByRole("button", { name: "Make a schedule" }).click();
  await expect.element(switchOn).toBeEnabled();
  expect(example.saved).toHaveLength(0);
  aSecond();
  await expect.element(switchOn).toHaveAttribute("data-starts", "true");
  await pressSwitch();
  await expect.poll(() => example.saved).toHaveLength(1);
});
