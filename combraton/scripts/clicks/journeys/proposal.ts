// The agent in the chat about a workflow proposes a change. Only the person's press does it.
import { expect } from "playwright/test";

import type { Move } from "../agents/play.ts";
import { journey, type Journey } from "../journey.ts";
import { card, letAgentDraw, panel, press, runFirst, see } from "../on-screen.ts";
import { buildOwl, draw } from "../plays.ts";

const COMMAND = "node --check birds.mjs";

// What it says is not what counts: the page shows the change that the server saved.
const proposes: readonly Move[] = [
  { do: "useTool", name: "workflow_drawing", input: { path: "first" } },
  {
    do: "useTool",
    name: "propose_change",
    input: {
      workflow: {
        steps: [
          { id: "build" },
          { id: "tests" },
          { id: "read", kind: "check", name: "Read the list", command: COMMAND, after: ["tests"] },
        ],
      },
      why: "Nothing looks at how the list is written.",
    },
  },
  { do: "say", text: "I propose one more check after the tests." },
];

// The first step waits for an answer, so the run goes on only when the person wants it to.
const play = {
  drawing: [draw("claude")],
  "Add the bird": [
    [{ do: "ask", question: "Which owl?", answers: ["Barn owl", "Snowy owl"] }, ...buildOwl],
  ],
  chat: [proposes],
} as const;

const newCard = "Read the list. Proof.";
const boxOf = (page: Journey["page"]) => page.getByRole("region", { name: "A proposed change" });

/** Asks for the check, and waits until the change stands there. */
async function askForIt(page: Journey["page"]) {
  const words = page.getByRole("textbox", { name: "To the whole workflow" });
  await words.fill("Check the list itself too.");
  await words.press("Enter");
  await expect(boxOf(page).getByRole("button", { name: "Apply", exact: true })).toBeVisible();
}

/** Presses the button of a box until all of it was read, as the box asks for it. */
async function readAndPress(box: ReturnType<typeof boxOf>, name: string) {
  await expect(async () => {
    await box.getByRole("button", { name, exact: true }).click({ timeout: 1000 });
    await expect(box).toBeHidden({ timeout: 2000 });
  }).toPass();
}

journey(
  "a proposed step is read, applied, taken back, and applied again, and then it runs",
  play,
  async ({ page }) => {
    await letAgentDraw(page);
    await runFirst(page);
    await see(page, "Which owl?");
    await page.getByRole("tab", { name: "Chat", exact: true }).click();
    await askForIt(page);
    const box = boxOf(page);
    await see(box, COMMAND);
    await see(page, "You see a proposed change.");
    // Nobody can have read it yet, so the first press does nothing.
    await box.getByRole("button", { name: "Apply", exact: true }).click();
    await see(box, "Read all of it first. Then press Apply again.");
    await expect(card(page, `New. ${newCard}`)).toBeVisible();

    await readAndPress(box, "Apply");
    const chat = panel(page, "The whole workflow");
    await see(chat, "You applied it: 1 new.");
    // Its sign says when it was added, and no agent has begun it.
    await expect(card(page, "Added ")).toHaveAccessibleName(new RegExp(newCard));
    await press(chat, "Take it back");
    const back = page.getByRole("region", { name: "Take it back" });
    await see(back, "What Take it back would do.");
    await readAndPress(back, "Take it back");
    await see(chat, "You took back what Claude Code had proposed.");
    await expect(card(page, newCard)).toBeHidden();

    await askForIt(page);
    await readAndPress(box, "Apply");
    await expect(card(page, newCard)).toBeVisible();
    const drawing = page.getByRole("group", { name: "The drawing" });
    await drawing.getByRole("button", { name: "Snowy owl" }).click();
    await expect(card(page, `${newCard} Passed`)).toBeVisible();
    await page.getByRole("tab", { name: "Chat", exact: true }).click();
    await see(chat, "The run finished.");
    await press(chat, "Take it back");
    await see(back, "This cannot be taken back.");
    await see(back, "This run is over, so nothing in it is taken back.");
  },
);
