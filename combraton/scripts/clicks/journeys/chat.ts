import { expect } from "playwright/test";

import { journey } from "../journey.ts";
import { panel, see } from "../on-screen.ts";
import { WITH_OWL } from "../project.ts";

journey(
  "a normal chat",
  { chat: [[{ do: "say", text: "There are two birds: the robin and the wren." }]] },
  async ({ page }) => {
    await page.getByRole("textbox").fill("Which birds are in the list?");
    await page.keyboard.press("Enter");
    await see(page, "There are two birds: the robin and the wren.");
    await see(page, "Which birds are in the list?");
  },
);

journey(
  "a chat shows what it changed, and Needs you leaves the message alone",
  {
    chat: [
      [
        { do: "write", file: "birds.mjs", text: WITH_OWL },
        { do: "say", text: "The owl is in the list now." },
      ],
    ],
  },
  async ({ page }) => {
    const message = page.getByRole("textbox");
    await message.fill("Add the owl");
    await page.getByRole("button", { name: /^Needs you/ }).click();
    const list = panel(page, "Nothing is waiting.");
    await expect(list).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    await expect(message).toHaveText("Add the owl");
    await message.press("End");
    await message.pressSequentially(" to the list");
    await message.press("Enter");
    await see(page, "The owl is in the list now.");
    await see(page, "Done: the change is made in 1 file.");
    const files = page.getByRole("region", { name: "Changed files" });
    await see(files, "1 file changed");
    await files.getByRole("button", { name: /^birds\.mjs/ }).click();
    await see(files, /owl/);
  },
);
