// Run starts nothing while a command was not read: not by its button, not by its key, not in any width.
// It opens every such command in the Plan and says so. What was read once starts with the next press.
import { CallError, type WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { ends, isClear, largeLetters } from "./clearSight";
import { liveExample, rememberPanel } from "./liveExample";
import { aReading, untilRead } from "./pressRun";

const runs = () => page.getByRole("button", { name: "Run", exact: true });
const plan = page.getByRole("complementary", { name: "The whole workflow" });
const underPlan = page.getByRole("region", { name: "This drawing" });
const codes = () => [...document.querySelectorAll<HTMLElement>("aside [data-command] code")];
const isRead = (text: HTMLElement | undefined) =>
  text !== undefined && ends(text).every((one) => isClear(one, text));

const press = {
  button: () => runs().click(),
  key: () => userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}"),
};

/** The example, with every start that reached the server, and what the server said to it. */
function starts(name: string, answers: readonly CallError[] = []) {
  const began: object[] = [];
  const example = liveExample(name, () => ({
    startRun: async (input) => {
      const answer = answers[began.push(input) - 1];
      if (answer) throw answer;
      return { runId: "first" };
    },
    saveProjectSetup: async () => ({}),
  }));
  return { began, example };
}

// Every command longer than a card can show, so that no card has shown one before the press.
const lengthen = (work: WorkView): WorkView => ({
  ...work,
  workflow: work.workflow && {
    ...work.workflow,
    steps: work.workflow.steps.map((step) =>
      step.kind === "check"
        ? { ...step, command: `${step.command} && echo ${"and so on ".repeat(20)}the end` }
        : step,
    ),
  },
});

const drawingShown = () => expect.element(page.getByRole("button", { name: "Fit" })).toBeVisible();

describe("the first press on Run, with commands that nobody read", () => {
  it.each([
    ["the button", "button", 1152],
    ["the key", "key", 1152],
    ["the button on a narrow page", "button", 700],
    ["the key on a narrow page", "key", 700],
    ["the button on a phone", "button", 390],
  ] as const)("shows them and starts nothing: %s", async (_which, by, width) => {
    const { began, example } = starts("edit-commands");
    using _panel = rememberPanel("hidden");
    example.changeWork(lengthen);
    await using _screen = await example.show({}, width);
    await drawingShown();
    await press[by]();
    await expect.element(plan).toBeVisible();
    // Both at once, the first one in clear sight and with the keyboard.
    await expect.poll(() => codes().length).toBe(2);
    await expect.poll(() => isRead(codes()[0])).toBe(true);
    await expect.poll(() => document.activeElement).toBe(codes()[0]);
    // Said where it can be seen: in the bar, or in the line under a panel that covers the bar.
    const said = page.getByText("Read these 2 commands first. Then press Run again.").last();
    await expect.element(said).toBeInViewport({ ratio: 1 });
    expect(underPlan.elements()).toHaveLength(width < 960 ? 1 : 0);
    expect(began).toHaveLength(0);
  });

  it("says it of one command, and starts with the press after it was read", async () => {
    const { began, example } = starts("draft");
    await using _screen = await example.show({ whole: "plan" }, 700);
    await expect.element(plan).toBeVisible();
    // Under a panel that covers the bar the line at the bottom has Run.
    await underPlan.getByRole("button", { name: "Run", exact: true }).click();
    await expect
      .element(underPlan.getByRole("status"))
      .toHaveTextContent("Read this command first. Then press Run again.");
    await expect.poll(() => isRead(codes()[0])).toBe(true);
    await untilRead();
    expect(began).toHaveLength(0);
    await press.key();
    await expect.poll(() => began.length).toBe(1);
    // The person sees the whole drawing begin.
    await expect.element(plan).not.toBeInTheDocument();
  });

  it("says so where the window has no room for a line of it, and starts once it has", async () => {
    const { began, example } = starts("draft");
    await using _screen = await (async () => {
      using _letters = largeLetters();
      const screen = await example.show({ whole: "plan" }, 360, 320);
      await expect.element(plan).toBeInTheDocument();
      for (const _press of [1, 2]) {
        await press.key();
        await expect
          .element(underPlan.getByRole("status"))
          .toHaveTextContent("This window is too small to read the commands that will run.");
        await aReading();
      }
      expect(began).toHaveLength(0);
      return screen;
    })();
    // The letters are as small as ever again.
    await expect
      .element(underPlan.getByRole("status"))
      .toHaveTextContent("Read this command first. Then press Run again.");
    await press.key();
    await untilRead();
    await press.key();
    await expect.poll(() => began.length).toBe(1);
  });

  it("goes on asking while a line of one was never in sight", async () => {
    const { began, example } = starts("edit-commands");
    example.changeWork(lengthen);
    await using _screen = await example.show({}, 1152, 420);
    await drawingShown();
    let presses = 0;
    for (; began.length === 0 && presses < 12; presses += 1) {
      await press.button();
      await aReading();
      if (began.length === 0 && presses === 0) expect(isRead(codes()[1])).toBe(false);
    }
    expect(presses).toBeGreaterThan(2);
    expect(began).toHaveLength(1);
  });
});

describe("a start that was asked for once", () => {
  const read = async () => {
    await press.button();
    await expect.poll(() => codes().every((one) => isRead(one)) && codes().length > 0).toBe(true);
    await untilRead();
  };

  it("does not ask again after a refusal of the server", async () => {
    const { began, example } = starts("edit-commands", [
      new CallError({ reason: "failed", message: "The disk is full.", nextAction: "Make room." }),
    ]);
    await using _screen = await example.show();
    await drawingShown();
    await read();
    await press.button();
    await expect.element(page.getByText("The disk is full.")).toBeVisible();
    await press.button();
    await expect.poll(() => began.length).toBe(2);
  });

  it("goes on after the question before the first run, with the drawing that was looked at", async () => {
    const { began, example } = starts("edit-commands", [
      new CallError({ reason: "setupNeeded", message: "Never run.", nextAction: "Say how." }),
    ]);
    await using _screen = await example.show();
    await drawingShown();
    await read();
    await press.button();
    await page.getByRole("button", { name: "Save and run" }).click();
    await expect.poll(() => began.length).toBe(2);
    expect(began[1]).toEqual(began[0]);
  });
});
