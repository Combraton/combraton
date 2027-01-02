// What a person does again and again, found by role and by the words on the screen.
import { expect, type Locator, type Page, test } from "playwright/test";

import { PROOF } from "./project.ts";

/** The goal of every made up piece of work. */
export const GOAL = "Add the owl to the list of birds";

/** A card of the drawing, by the start of what a screen reader says: name, who does it and state. */
export const card = (page: Page, says: string): Locator =>
  page.getByRole("group", { name: "The drawing" }).getByRole("button", { name: says });

/** The panel at the side, which has this title. */
export const panel = (page: Page, title: string): Locator =>
  page.getByRole("complementary").filter({ hasText: title });

/** Waits until this text is on the screen. */
export const see = (page: Page | Locator, text: string | RegExp): Promise<void> =>
  expect(page.getByText(text).first()).toBeVisible();

/** Presses the button with exactly this name. */
export const press = (page: Page | Locator, name: string): Promise<void> =>
  page.getByRole("button", { name, exact: true }).click();

/** Goes to the Plan of the whole workflow. A draft that can run opens on its chat. */
export const openPlan = (page: Page): Promise<void> =>
  page.getByRole("tab", { name: "Plan", exact: true }).click();

/** Opens the list of chats at the side. In this window it folds beside a drawing and its panel. */
export async function openChats(page: Page): Promise<void> {
  const toggle = page.getByRole("button", { name: "Toggle main sidebar" });
  if ((await toggle.getAttribute("aria-pressed")) === "false") await toggle.click();
}

/** Starts a new chat in the made up project, which the app asks for. */
export async function newChat(page: Page): Promise<void> {
  await openChats(page);
  await press(page, "New chat");
  await page.getByRole("dialog").getByRole("option", { name: /birds/ }).click();
}

/** Chooses the template "Build, then review", fills in its fields and shows the drawing. */
export async function drawFromTemplate(page: Page): Promise<void> {
  await test.step("draw from a template", async () => {
    await press(page, "Workflow");
    const start = page.getByRole("region", { name: "New workflow" });
    await start.getByText("Build, then review", { exact: true }).click();
    await start.getByLabel("What should be built?").fill(GOAL);
    await start.getByLabel("Which command proves that it works?").fill(PROOF);
    await press(start, "Show the drawing");
    await see(page, "Not started. Nothing runs until you press Run.");
  });
}

/** Writes the goal, lets an agent draw and waits for its drawing. */
export async function letAgentDraw(page: Page): Promise<void> {
  await test.step("let an agent draw", async () => {
    await press(page, "Workflow");
    await see(page, "Write your goal below. The agent draws the steps");
    await page.getByRole("textbox").fill(GOAL);
    await press(page, "Draw the workflow");
    await see(page, "Not started. Nothing runs until you press Run.");
  });
}

/**
 * Presses Run as somebody who has read the commands on the cards. The button knows when each of them
 * was in clear sight for long enough. Before that a press starts nothing.
 */
export async function pressRun(page: Page): Promise<void> {
  const run = page.getByRole("button", { name: "Run", exact: true });
  await expect(run).toHaveAttribute("data-starts", "true");
  await run.click();
}

/** Presses Run for the first time in a project, which asks once how a copy gets ready. */
export async function runFirst(page: Page): Promise<void> {
  await test.step("run", async () => {
    await pressRun(page);
    await press(page.getByRole("dialog"), "Save and run");
  });
}
