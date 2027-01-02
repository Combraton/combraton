// The drawing in a real browser, with the app's own styles, on the examples of @combraton/web.
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";
import { pressRun } from "./pressRun";

const show = (name: string) => liveExample(name).show();

describe("the drawing of a piece of work", () => {
  it("fits eight steps on one screen", async () => {
    await using screen = await show("eight-steps");
    await expect.element(screen.getByRole("button", { name: /^Keep the change\./ })).toBeVisible();
    const main = screen.container.querySelector("main");
    await expect.poll(() => (main ? main.scrollHeight - main.clientHeight : null)).toBe(0);
  });

  it("moves between cards with the keyboard and gives it back when a panel closes", async () => {
    await using screen = await show("done");
    const first = screen.getByRole("button", { name: /^Read how sending works\./ });
    const below = screen.getByRole("button", { name: /^Plan the retry rules\./ });
    await expect.element(first).toBeVisible();
    (first.element() as HTMLElement).focus();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(below).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    const close = screen.getByRole("button", { name: "Back to the whole workflow" });
    await expect.element(close).toBeVisible();
    (close.element() as HTMLElement).focus();
    await userEvent.keyboard("{Escape}");
    await expect.element(close).not.toBeInTheDocument();
    await expect.element(below).toHaveFocus();
  });

  it("answers the question at its card with the number of the answer", async () => {
    await using screen = await show("question");
    const card = screen.getByRole("button", { name: /^How long to try\./ });
    await expect.element(card).toBeVisible();
    (card.element() as HTMLElement).focus();
    await userEvent.keyboard("2");
    await expect.element(screen.getByText("Sent.")).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "6 hours" })).toBeDisabled();
  });

  it("asks before the first run how to make a folder ready, with nothing ticked", async () => {
    await using screen = await show("draft");
    const run = screen.getByRole("button", { name: "Run", exact: true });
    await pressRun();
    const command = screen.getByRole("textbox", { name: "Command that makes a new copy ready" });
    await expect.element(command).toHaveFocus();
    await expect.element(screen.getByRole("checkbox")).not.toBeChecked();
    await userEvent.keyboard("{Escape}");
    await expect.element(command).not.toBeInTheDocument();
    await expect.element(run).toHaveFocus();
  });

  it("asks before it ends a paused run", async () => {
    await using screen = await show("failed");
    await screen.getByRole("button", { name: "Decide what to do" }).click();
    await screen.getByRole("button", { name: "End the run" }).click();
    await expect.element(screen.getByRole("button", { name: "End it" })).toBeVisible();
    await screen.getByRole("button", { name: "Keep it" }).click();
    await expect.element(screen.getByRole("button", { name: "End the run" })).toBeVisible();
  });
});
