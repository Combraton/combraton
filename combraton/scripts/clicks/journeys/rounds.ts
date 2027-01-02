import { expect } from "playwright/test";

import { journey } from "../journey.ts";
import { card, drawFromTemplate, letAgentDraw, panel, press, runFirst, see } from "../on-screen.ts";
import { approve, buildOwl, buildWrongBird, draw } from "../plays.ts";

journey(
  "a review sends the work back once",
  {
    "Build it": [buildWrongBird, buildOwl],
    "Review the change": [
      [
        {
          do: "handIn",
          result: "The owl is missing",
          verdict: "sendBack",
          mustChange: "Add the owl, not the crow.",
        },
      ],
      approve,
    ],
  },
  async ({ page }) => {
    await drawFromTemplate(page);
    await see(page, "at most 3 times");
    await runFirst(page);
    await see(page, "Waiting for your answer: Decide what happens.");
    await see(page, "Round 2 of 4");
    await card(page, "Build it. Claude Code. Its check passed.").click();
    await see(panel(page, "Build it"), "round 2");
    await see(
      panel(page, "Build it"),
      "Round 2, sent back by the review: Add the owl, not the crow.",
    );
    await page.getByText("Given", { exact: true }).click();
    const why = panel(page, "Build it").getByRole("region", { name: "Why it was sent back" });
    await see(why, "Add the owl, not the crow.");
  },
);

journey(
  "a check fails until its rounds are used up, and a note helps",
  {
    drawing: [draw("claude")],
    "Add the bird": [buildWrongBird, buildWrongBird, buildOwl],
  },
  async ({ page }) => {
    await letAgentDraw(page);
    await runFirst(page);
    await expect(card(page, "Run the tests. Proof. Failed.")).toBeVisible();
    await press(page, "Decide what to do");
    await see(page, "“Run the tests” still fails after going back once.");
    await page.getByLabel("A note for the new try").fill("The owl, not the crow.");
    await press(page, "Send it back with this note");
    await see(page, "“Run the tests” passed.");
    await card(page, "Add the bird. Claude Code. Its check passed.").click();
    await page.getByText("Given", { exact: true }).click();
    const said = panel(page, "Add the bird").getByRole("region", { name: "What you said" });
    await see(said, "The owl, not the crow.");
  },
);
