// Escape closes the panel, and never takes words with it that are not saved or sent.
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";

describe("the keyboard, when a panel closes", () => {
  it("goes back to the card from inside the panel", async () => {
    await using screen = await liveExample("done").show({});
    const card = screen.getByRole("button", { name: /^Build the retry queue\. / });
    await card.click();
    const search = screen.getByRole("searchbox", { name: "Search this chat" });
    await search.click();
    await expect.element(search).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(search).not.toBeInTheDocument();
    await expect.element(card).toHaveFocus();
  });

  it("goes back to the button that opened the list of what waits", async () => {
    await using screen = await liveExample("question").show({});
    const button = screen.getByRole("button", { name: /^Needs you/ });
    await button.click();
    await expect.element(screen.getByRole("complementary")).toBeVisible();
    await expect.element(button).not.toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(button).toHaveFocus();
  });

  it("goes to the drawing when that button is gone", async () => {
    await using screen = await liveExample("question").show({});
    const button = screen.getByRole("button", { name: /^Answer \d/ });
    await button.click();
    button.element().remove();
    const list = screen.getByRole("complementary");
    await expect.element(list).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(list).not.toBeInTheDocument();
    expect(document.activeElement?.closest("[data-step]")).not.toBeNull();
  });
});

describe("Escape in a field of the panel", () => {
  it("closes the editor of a step, in which every letter is saved", async () => {
    await using screen = await liveExample("draft").show({ stepId: "build" });
    const panel = screen.getByRole("complementary");
    const name = panel.getByRole("textbox", { name: "Name", exact: true });
    await name.click();
    await userEvent.keyboard("{Escape}");
    await expect.element(panel).not.toBeInTheDocument();
  });

  it("closes the panel from a note in which nothing is written", async () => {
    await using screen = await liveExample("question").show({ page: "needsYou" });
    const list = screen.getByRole("complementary");
    await list.getByRole("button", { name: "Send it back with a note" }).first().click();
    await expect
      .element(list.getByRole("textbox", { name: "What should be different?" }))
      .toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(list).not.toBeInTheDocument();
  });

  it("keeps the panel while a note has words, also from the button beside it", async () => {
    await using screen = await liveExample("done").show({ stepId: "plan" });
    const panel = screen.getByRole("complementary");
    await panel.getByRole("button", { name: "Redo this step" }).first().click();
    const note = panel.getByRole("textbox").first();
    await note.fill("Ask the shop first");
    await userEvent.keyboard("{Escape}");
    await aMoment();
    await expect.element(note).toHaveValue("Ask the shop first");
    (panel.getByRole("button", { name: "Cancel" }).element() as HTMLElement).focus();
    await userEvent.keyboard("{Escape}");
    await aMoment();
    await expect.element(note).toHaveValue("Ask the shop first");
  });

  it("keeps a note in the panel, wherever the keyboard is", async () => {
    await using screen = await liveExample("done").show({ stepId: "plan" });
    const panel = screen.getByRole("complementary");
    await panel.getByRole("button", { name: "Redo this step" }).first().click();
    const note = panel.getByRole("textbox").first();
    await note.fill("Ask the shop first");
    const search = panel.getByRole("searchbox", { name: "Search this chat" });
    await search.fill("queue");
    await userEvent.keyboard("{Escape}");
    await expect.element(search).toHaveValue("");
    await userEvent.keyboard("{Escape}");
    await aMoment();
    await expect.element(note).toHaveValue("Ask the shop first");
    await note.fill("");
    await userEvent.keyboard("{Escape}");
    await expect.element(panel).not.toBeInTheDocument();
  });

  it("empties the search first, and closes the panel after that", async () => {
    await using screen = await liveExample("done").show({ stepId: "build" });
    const panel = screen.getByRole("complementary");
    const search = panel.getByRole("searchbox", { name: "Search this chat" });
    await search.fill("queue");
    await expect.element(panel.getByRole("status")).toHaveTextContent("3 lines with “queue”.");
    await userEvent.keyboard("{Escape}");
    await expect.element(search).toHaveValue("");
    await expect.element(search).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(panel).not.toBeInTheDocument();
  });
});
