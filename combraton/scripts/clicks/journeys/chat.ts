import { journey } from "../journey.ts";
import { see } from "../on-screen.ts";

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
