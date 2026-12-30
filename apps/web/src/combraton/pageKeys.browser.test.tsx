// The keys of a drawing: they work as soon as it is on the screen, and never while something is typed.
import { DEFAULT_RESOLVED_KEYBINDINGS } from "@combraton-base/shared/keybindings";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { keysFrom } from "./keys";
import { aMoment, liveExample, sheet } from "./liveExample";
import { untilRead } from "./pressRun";
import { places } from "./unsavedPlaces";

const cards = () => document.querySelectorAll("[data-step]").length;
const width = () => document.querySelector("[data-step]")!.getBoundingClientRect().width;
const cardWithKeyboard = () =>
  document.activeElement?.closest<HTMLElement>("[data-step]")?.dataset.step ?? null;

// With the table of the app, as it is before anybody changes it.
const mod = navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl";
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
    await untilRead();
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

  it("take the question about a branch away when the person starts the path", async () => {
    let started = () => {};
    await using screen = await open("done", () => ({
      branchFrom: async () => {
        started();
        return { runId: "done-run-2" };
      },
    }));
    started = () =>
      screen.changeWork((work) => ({
        ...work,
        runs: work.runs.flatMap((run) => [run, { ...run, runId: "done-run-2", path: "second" }]),
      }));
    await userEvent.keyboard("b");
    const question = screen.getByRole("dialog", { name: "Branch from a step" });
    await question.getByRole("button", { name: "Start the new path" }).click();
    await expect
      .element(screen.getByText("New path started. The first path is kept."))
      .toBeVisible();
    await expect.element(question).not.toBeInTheDocument();
    await expect.poll(cardWithKeyboard).not.toBeNull();
  });

  it("keep the question about a branch with its words when another window starts the path", async () => {
    await using screen = await open("done");
    await userEvent.keyboard("b");
    const question = screen.getByRole("dialog", { name: "Branch from a step" });
    const note = question.getByRole("textbox", { name: "What should be different?" });
    await note.fill("No new table.");
    await userEvent.keyboard("{Escape}");
    await expect.element(question).not.toBeInTheDocument();
    expect(places()).toEqual(["Your words in “Branch from a step”"]);
    // Right after a field has gone, a letter may still be meant for it.
    await userEvent.keyboard("{Tab}b");
    await expect.element(note).toHaveValue("No new table.");
    screen.changeWork((work) => ({
      ...work,
      runs: work.runs.flatMap((run) => [run, { ...run, runId: "done-run-2", path: "second" }]),
    }));
    await expect
      .element(question.getByRole("alert"))
      .toHaveTextContent("This work has its new path already. Your note was not sent.");
    await expect.element(note).toHaveValue("No new table.");
    await question.getByRole("button", { name: "Close" }).last().click();
    await expect.element(question).not.toBeInTheDocument();
    expect(places()).toEqual([]);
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
    await screen.getByRole("button", { name: "Name and template" }).click();
    await screen.getByRole("button", { name: "Change the name and the summary" }).click();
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

  it("draw an arrow from the open step when no card has the keyboard", async () => {
    await using screen = await open("draft");
    const card = (id: string) => document.querySelector<HTMLElement>(`[data-step="${id}"] button`)!;
    card("read").click();
    await expect.element(sheet).toBeVisible();
    (document.activeElement as HTMLElement).blur();
    await userEvent.keyboard("c");
    await expect
      .element(screen.getByText(/^Choose the step after “?Read how sending works/))
      .toBeVisible();
    // The panel stays, and a click on a card ends the arrow there.
    await expect.element(sheet).toBeVisible();
    card("tests").click();
    await expect.element(screen.getByText(/^Choose the step after/)).not.toBeInTheDocument();
    await expect.element(screen.getByRole("button", { name: "Undo", exact: true })).toBeEnabled();
    (document.activeElement as HTMLElement).blur();
    await userEvent.keyboard("c");
    await expect.element(screen.getByText(/^Choose the step after/)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(screen.getByText(/^Choose the step after/)).not.toBeInTheDocument();
    await expect.element(sheet).toBeVisible();
  });

  it("go to the chat of the drawing and back", async () => {
    await using screen = await open("draft");
    await userEvent.keyboard("v");
    await expect
      .element(screen.getByRole("tab", { name: "Chat" }))
      .toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("group", { name: "The drawing" }).elements()).toHaveLength(0);
    await userEvent.keyboard("v");
    await expect.element(screen.getByRole("group", { name: "The drawing" })).toBeVisible();
  });
});

const designed = [
  "Tab / Shift Tab: Move between controls and cards",
  "Arrow keys: Move between cards",
  "Enter: Open the focused card",
  "Esc: Close, or step back",
  "N: Needs you",
  "M: Project memory",
  "T: Templates",
  "O: New chat",
  "V: Switch between Chat and Drawing",
  "/: Search",
  "Enter: Send from the message box",
  "P: Project (zoom out)",
  "G: All projects",
  "F: Fit the drawing",
  "+ / -: Zoom",
  "A: Add an agent (draft)",
  "L: Add a review loop (draft)",
  "K: Add a check (draft)",
  "C: Connect from the selected card (draft)",
  "Delete: Remove the selected step (draft)",
  "B: Branch from the selected step",
  `${mod} Enter: Run the drawing`,
  "D: Light or dark",
  `${mod} K: Search everything`,
  "1 2 3: Answer a question",
];
const list = () => page.getByRole("dialog", { name: "Keyboard" });
const rows = () => [...list().element().querySelectorAll("dl > div")];

describe("the window with all keys", () => {
  it("is one list in the order of the design, which needs no scrolling", async () => {
    await page.viewport(1440, 900);
    await using _ = await open("draft");
    await userEvent.keyboard("?");
    await expect.element(list()).toBeVisible();
    expect(
      rows().map(
        (row) => `${row.querySelector("dd")!.textContent}: ${row.querySelector("dt")!.textContent}`,
      ),
    ).toEqual(designed);
    const { scrollHeight, clientHeight } = list().element().querySelector("dl")!.parentElement!;
    expect(scrollHeight).toBeLessThanOrEqual(clientHeight);
    await expect
      .element(list().getByText("In a chat, a letter that you type goes into the message box."))
      .toBeVisible();
    await expect.element(list().getByRole("button", { name: /See and change/ })).toBeVisible();
  });

  it("opens with ? and with the button, and Escape closes only it", async () => {
    await using screen = await open("draft");
    await userEvent.keyboard("?");
    await expect.element(list()).toBeVisible();
    await expect.element(list().getByText("Needs you", { exact: true })).toBeVisible();
    await expect.element(list().getByText("Run the drawing")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect.element(list()).not.toBeInTheDocument();
    await screen.getByRole("button", { name: "Keyboard", exact: true }).click();
    await expect.element(list()).toBeVisible();
    // Behind it nothing hears a key.
    await userEvent.keyboard("v");
    await aMoment();
    await expect.element(screen.getByRole("group", { name: "The drawing" })).toBeInTheDocument();
  });
});
