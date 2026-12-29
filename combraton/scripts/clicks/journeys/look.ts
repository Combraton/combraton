import { expect } from "playwright/test";

import { journey } from "../journey.ts";
import {
  card,
  drawFromTemplate,
  GOAL,
  letAgentDraw,
  newChat,
  openChats,
  panel,
  press,
  runFirst,
  see,
} from "../on-screen.ts";
import { approve, buildOwl, draw } from "../plays.ts";
import { PROOF } from "../project.ts";

journey(
  "a step shows its commands and files, and its chat leads back",
  { drawing: [draw("claude")], "Add the bird": [buildOwl] },
  async ({ page }) => {
    await letAgentDraw(page);
    await runFirst(page);
    await see(page, "“Run the tests” passed.");
    await card(page, "Add the bird. Claude Code. Its check passed.").click();
    const step = panel(page, "Add the bird");
    await see(step, "The owl is in the list now.");
    // The work of a step stands open, each command on its own line.
    await see(step, `Ran ${PROOF}`);
    await expect(step.getByText("birds.mjs", { exact: true })).toBeVisible();
    const search = step.getByRole("searchbox", { name: "Search this chat" });
    await search.fill("nobody said this");
    await see(step, "Nothing found for “nobody said this”.");
    await search.fill("owl is in the list");
    await see(step, /^\d lines? with “owl is in the list”\./);
    await search.press("Escape");
    await expect(search).toHaveValue("");
    await step.getByText("Changes", { exact: true }).click();
    await see(step, "birds.mjs");
    await step.getByRole("application", { name: "The lines of the change" }).focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Why a snowy one?");
    await page.keyboard.press("ControlOrMeta+Enter");
    await see(step, "1 comment waits in your message.");
    await press(step, "Open full chat");
    await expect(page).not.toHaveURL(/\/work\//);
    await see(page, "The owl is in the list now.");
    await page.getByText("Drawing", { exact: true }).click();
    await see(page, "“Run the tests” passed.");
  },
);

journey(
  "a question waits under Needs you",
  { "Build it": [buildOwl], "Review the change": [approve] },
  async ({ page }) => {
    await drawFromTemplate(page);
    await runFirst(page);
    await see(page, "Waiting for your answer: Decide what happens.");
    await newChat(page);
    await expect(page).not.toHaveURL(/\/work\//);
    const chats = page.getByRole("navigation", { name: "Chats" });
    await see(chats, "Waiting for you");
    await chats.getByRole("button", { name: new RegExp(`^${GOAL}`) }).click();
    await see(page, "Waiting for your answer: Decide what happens.");
    await page.getByRole("button", { name: /^Needs you/ }).click();
    const list = panel(page, "Needs you");
    await see(list, GOAL);
    await press(list, "Keep it");
    await see(page, "“Prove that it works” passed.");
    await expect(chats.getByText("Waiting for you", { exact: true })).toBeHidden();
  },
);

journey(
  "finished work goes into the archive",
  { drawing: [draw("claude")], "Add the bird": [buildOwl] },
  async ({ page }) => {
    await letAgentDraw(page);
    await runFirst(page);
    await see(page, "“Run the tests” passed.");
    const chats = page.getByRole("navigation", { name: "Chats" });
    const row = chats.getByRole("button", { name: /^Add the owl/ });
    await openChats(page);
    await row.hover();
    await press(chats, "Archive Add the owl");
    await expect(row).toBeHidden();
    await see(page, "This work is archived.");

    await press(page, "Settings");
    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await press(page, "Unarchive Add the owl");
    await see(page, "No archived chats");
    await page.goBack();
    await expect(row).toBeVisible();
  },
);
