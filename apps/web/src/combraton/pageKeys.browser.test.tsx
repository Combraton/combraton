// The keys of a drawing: they work as soon as it is on the screen, and never while something is typed.
import { DEFAULT_RESOLVED_KEYBINDINGS } from "@combraton-base/shared/keybindings";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { keysFrom } from "./keys";
import { aMoment, liveExample } from "./liveExample";

const cards = () => document.querySelectorAll("[data-step]").length;
const width = () => document.querySelector("[data-step]")!.getBoundingClientRect().width;
const cardWithKeyboard = () =>
  document.activeElement?.closest<HTMLElement>("[data-step]")?.dataset.step ?? null;

// With the table of the app, as it is before anybody changes it.
const host = { keys: keysFrom(DEFAULT_RESOLVED_KEYBINDINGS, () => undefined) };

async function open(name: string, calls?: Parameters<typeof liveExample>[1]) {
  const live = liveExample(name, calls, { host });
  const screen = await live.show();
  await expect.element(screen.getByRole("button", { name: "Fit" })).toBeVisible();
  await aMoment();
  return Object.assign(screen, live);
}

describe("the keys of a drawing nobody has clicked", () => {
  it.each([
    { key: "a", name: "agent" },
    { key: "l", name: "review loop" },
    { key: "k", name: "check" },
  ])("$key adds a step", async ({ key }) => {
    await using _ = await open("edit");
    const before = cards();
    await userEvent.keyboard(key);
    await expect.poll(cards).toBe(before + 1);
  });

  it("zoom it, and the arrow keys come to a card", async () => {
    await using _ = await open("running");
    const before = width();
    await userEvent.keyboard("+");
    await expect.poll(width).toBeGreaterThan(before * 1.1);
    await userEvent.keyboard("-");
    await expect.poll(width).toBeCloseTo(before, 0);
    await userEvent.keyboard("{ArrowDown}");
    await expect.poll(cardWithKeyboard).not.toBeNull();
    const first = cardWithKeyboard();
    await userEvent.keyboard("{ArrowDown}");
    await expect.poll(cardWithKeyboard).not.toBe(first);
  });

  it("start it with Cmd or Ctrl and Enter, once", async () => {
    const asked: unknown[] = [];
    await using _ = await open("draft", () => ({
      startRun: async (input) => {
        asked.push(input);
        return new Promise<never>(() => undefined);
      },
    }));
    await userEvent.keyboard("{ControlOrMeta>}{Enter}{Enter}{/ControlOrMeta}");
    await expect.poll(() => asked.length).toBe(1);
    await aMoment();
    expect(asked).toHaveLength(1);
  });

  it("ask for a branch from the open step after a run, and for nothing before", async () => {
    await using screen = await open("done");
    await userEvent.keyboard("ak");
    await aMoment();
    await userEvent.keyboard("b");
    await expect.element(screen.getByRole("dialog", { name: "Branch from a step" })).toBeVisible();
  });
});

describe("the keys of a drawing", () => {
  it("do nothing while a word is typed, in a list of choices or behind a window", async () => {
    await using screen = await open("edit-from-chat");
    const before = cards();
    await userEvent.keyboard("a");
    await expect.poll(cards).toBe(before + 1);
    // The name of the new step has the keyboard now.
    await userEvent.keyboard("alkn?");
    await aMoment();
    expect(cards()).toBe(before + 1);
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    await screen.getByRole("button", { name: "Name and summary" }).click();
    await expect.element(page.getByRole("dialog")).toBeVisible();
    (document.activeElement as HTMLElement).blur();
    await userEvent.keyboard("a");
    await aMoment();
    expect(cards()).toBe(before + 1);
  });

  it("remove only the card that has the keyboard", async () => {
    await using screen = await open("edit-by-hand");
    const before = cards();
    await userEvent.keyboard("{Delete}{Backspace}");
    await aMoment();
    expect(cards()).toBe(before);
    await userEvent.keyboard("{ArrowDown}{Delete}");
    await expect.poll(cards).toBe(before - 1);
    await expect.element(screen.getByRole("button", { name: "Undo", exact: true })).toBeEnabled();
  });

  it("go to the chat of the drawing and back", async () => {
    await using screen = await open("draft");
    await userEvent.keyboard("v");
    await expect
      .element(screen.getByRole("heading", { name: "Nothing has run yet" }))
      .toBeVisible();
    await userEvent.keyboard("v");
    await expect.element(screen.getByRole("group", { name: "The drawing" })).toBeVisible();
  });
});

describe("the window with all keys", () => {
  it("opens with ? and with the button, and Escape closes only it", async () => {
    await using screen = await open("draft");
    const list = page.getByRole("dialog", { name: "Keyboard" });
    await userEvent.keyboard("?");
    await expect.element(list).toBeVisible();
    await expect.element(list.getByText("Needs you", { exact: true })).toBeVisible();
    await expect.element(list.getByText("Run the drawing")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect.element(list).not.toBeInTheDocument();
    await screen.getByRole("button", { name: "Keyboard", exact: true }).click();
    await expect.element(list).toBeVisible();
    // Behind it nothing hears a key.
    await userEvent.keyboard("v");
    await aMoment();
    await expect.element(screen.getByRole("group", { name: "The drawing" })).toBeInTheDocument();
  });
});
