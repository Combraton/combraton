// What the log of all steps says of now and of the end, and what a person can do there.
import "../../index.css";

import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import type { Screen } from "../../../test/render";
import { logPage } from "./fixtures/logPage";

const steps = { page: "steps" } as const;
const log = (screen: Screen) => screen.getByRole("region", { name: "Log" });
const button = (screen: Screen, name: string) => log(screen).getByRole("button", { name });

describe("while the run goes on", () => {
  it("has one live line for each step that works now, and no end", async () => {
    await using screen = await logPage("running").show(steps);
    await expect.element(log(screen).getByText("Now").first()).toBeVisible();
    await expect.element(log(screen).getByRole("region", { name: "Done" })).not.toBeInTheDocument();
  });

  it("lets the person answer a question, by a click or by its number", async () => {
    const live = logPage("question");
    await using screen = await live.show(steps);
    const waits = log(screen).getByRole("region", { name: "Needs you" });
    await expect.element(waits).toBeVisible();
    const first = waits.getByRole("button", { name: "6 hours" });
    (first.element() as HTMLElement).focus();
    await userEvent.keyboard("1");
    await expect.poll(() => live.sent).toMatchObject([{ call: "answer" }]);
  });

  it("offers the answers to a permission that an agent waits for", async () => {
    await using screen = await logPage("permission").show(steps);
    const waits = log(screen).getByRole("region", { name: "Needs you" });
    for (const name of ["Allow once", "Don't allow", "Allow for this run"]) {
      await expect.element(waits.getByRole("button", { name })).toBeVisible();
    }
  });

  it("says which path asks, where another one can ask the same", async () => {
    await using screen = await logPage("paths-permission").show(steps);
    const waits = log(screen).getByRole("region", { name: "Needs you" });
    await expect.element(waits.getByText("New path", { exact: true })).toBeVisible();
    await expect.element(waits.getByRole("group", { name: /^New path\. / })).toBeVisible();
  });
});

describe("when the run is over", () => {
  it("says what was proved, and leads to the receipt", async () => {
    await using screen = await logPage("done").show(steps);
    const done = log(screen).getByRole("region", { name: "Done" });
    await expect.element(done.getByText(/^Proved: Notification tests/)).toBeVisible();
    await done.getByRole("button", { name: "See the receipt" }).click();
    await expect.element(log(screen)).not.toBeInTheDocument();
  });

  it("leads to the step from which another path starts", async () => {
    await using screen = await logPage("done").show(steps);
    await button(screen, "Try another plan").click();
    await expect
      .element(screen.getByRole("complementary").getByText("Plan the retry rules"))
      .toBeVisible();
  });
});

it("goes to what went wrong last, also when a filter hides it", async () => {
  await using screen = await logPage("done").show(steps);
  await button(screen, "Messages only").click();
  await expect.element(log(screen).getByText("npm test -- notify")).not.toBeInTheDocument();
  await button(screen, "Go to it").click();
  await expect.element(button(screen, "Everything")).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() => document.activeElement?.textContent)
    .toMatch(/npm test -- notify.*Failed/);
  await expect.element(log(screen).getByText("Failed")).toBeInViewport();
  expect(document.activeElement).toHaveAttribute("data-found");
});

it("gives the keyboard to the card of a step when its panel closes", async () => {
  await using screen = await logPage("done").show(steps);
  await button(screen, "Notification tests. Show it in the drawing").last().click();
  const panel = screen.getByRole("complementary");
  await expect.element(panel).toBeVisible();
  (panel.getByRole("button").first().element() as HTMLElement).focus();
  await userEvent.keyboard("{Escape}");
  await expect.element(panel).not.toBeInTheDocument();
  await expect
    .poll(() => document.activeElement?.closest("[data-step]")?.textContent)
    .toContain("Notification tests");
});

it("copies a report about the whole run after the person has read it", async () => {
  const live = logPage("done");
  await using screen = await live.show(steps);
  await button(screen, "Copy for debugging").click();
  const report = screen.getByRole("dialog");
  await expect.element(report).toBeVisible();
  await report.getByRole("button", { name: /^Copy/ }).click();
  await expect.poll(() => live.sent).toMatchObject([{ call: "copyText" }]);
  expect(String(live.sent[0]?.input)).toMatch(/Goal: .*Checks that failed.*npm test -- notify/s);
});
