// Run as somebody presses it who has read the commands. A press before that starts nothing.
import { expect } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

// Under a panel that covers the bar there is a second one, in the line at the bottom.
const run = () => page.getByRole("button", { name: "Run", exact: true }).last();

/** Waits until every command was in clear sight for long enough. The button knows when that is. */
export const untilRead = () => expect.element(run()).toHaveAttribute("data-starts", "true");

/** Presses Run once every command was read. */
export async function pressRun() {
  await untilRead();
  await run().click();
}

/** The time that a person takes for the lines in sight, where more are to come. */
export const aReading = () => new Promise((resolve) => setTimeout(resolve, 1300));
