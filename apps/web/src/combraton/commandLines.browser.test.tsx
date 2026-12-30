// Who reads a command for safety reads it line by line. A line that ends after a hyphen shows another
// command: "-- --" and in the next line "reporter=verbose". So a line ends at a space.
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { fakeTimers } from "../../test/render";
import { largeLetters } from "./clearSight";
import { aMoment, openPlan } from "./liveExample";
import { aSecond, draftWith, goesBy, inPlan, press, startedNothing } from "./oneCommand";

const command =
  "npm test -- notify && npm run test:twice -- --reporter=verbose --max-old-space-size=4096 --no-file-parallelism";
const onCard = () => document.querySelector<HTMLElement>("[data-command-line]");

/** The text as its lines are broken on the screen now. */
function linesAsRead(text: Element): readonly string[] {
  const nodes = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  const one = document.createRange();
  const lines: { top: number; words: string }[] = [];
  while (nodes.nextNode()) {
    const { currentNode } = nodes;
    for (const [at, letter] of [...(currentNode.textContent ?? "")].entries()) {
      one.setStart(currentNode, at);
      one.setEnd(currentNode, at + 1);
      const { top } = one.getBoundingClientRect();
      const last = lines.at(-1);
      // A gap at the end of a line has no place of its own.
      if (last && (letter === " " || Math.abs(last.top - top) < 4)) last.words += letter;
      else lines.push({ top, words: letter });
    }
  }
  return lines.map(({ words }) => words.trim());
}

/** The words that are cut although a line has room for all of them. */
function cutWords(text: Element, words = command): readonly string[] {
  const lines = linesAsRead(text);
  const letters = Math.max(...lines.map(({ length }) => length));
  const whole = new Set(lines.flatMap((line) => line.split(" ")));
  return words.split(" ").filter((word) => !whole.has(word) && word.length <= letters);
}

function copied(text: Element) {
  getSelection()?.selectAllChildren(text);
  const words = getSelection()?.toString();
  getSelection()?.removeAllRanges();
  return words;
}

async function opened() {
  await openPlan();
  const plan = page.getByRole("complementary", { name: "The whole workflow" });
  await plan.getByRole("button", { name: /^Notification tests/ }).click();
  await expect.poll(inPlan).not.toBeNull();
  return inPlan()!;
}

const inPanel = () => document.querySelector<HTMLElement>("aside [data-command] code");
const field = page.getByRole("textbox", { name: "Command that must pass" });

describe("the lines of a command in the panel of its check", () => {
  // The field breaks this one after a hyphen, as every browser does.
  it.each([
    [1440, "100%"],
    [390, "100%"],
    [1440, "200%"],
  ])("end at a space below the field, %i wide with letters of %s", async (width, size) => {
    using _letters = largeLetters(size);
    using _time = fakeTimers();
    const { began, show } = draftWith(command);
    await using _screen = await show({ stepId: "tests" }, width);
    await expect.element(field).toHaveValue(command);
    await expect.poll(() => (goesBy(100), inPanel()?.textContent)).toBe(command);
    await expect.element(page.getByText("This runs", { exact: true })).toBeVisible();
    expect(cutWords(inPanel()!)).toEqual([]);
    expect(copied(inPanel()!)).toBe(command);
    // Whoever saw only the field has not read it.
    document.querySelector<HTMLElement>("aside [data-command]")!.style.display = "none";
    aSecond();
    await press.key();
    await startedNothing(began);
  });

  it.each([1440, 390])("stand once where no line is broken, %i wide", async (width) => {
    await using _screen = await draftWith("npm test -- orders").show({ stepId: "tests" }, width);
    await expect.element(field).toHaveValue("npm test -- orders");
    await aMoment();
    expect(inPanel()).toBeNull();
  });
});

describe("the lines of a command", () => {
  it.each([1440, 1152, 1000])("end at a space in the Plan, %i wide", async (width) => {
    await using _screen = await draftWith(command).show({}, width);
    const text = await opened();
    expect(linesAsRead(text).length).toBeGreaterThan(1);
    expect(linesAsRead(text).join(" ")).toBe(command);
    expect(copied(text)).toBe(command);
  });

  it("cut a word inside only where it is longer than the line, with large letters", async () => {
    using _large = largeLetters();
    await using _screen = await draftWith(command).show({}, 2000);
    const text = await opened();
    expect(cutWords(text)).toEqual([]);
    expect(copied(text)).toBe(command);
  });

  it("end at a space on a card too", async () => {
    await using _screen = await draftWith(command, { name: "edit-one" }).show({}, 1440);
    await expect.poll(onCard).not.toBeNull();
    expect(linesAsRead(onCard()!).slice(0, 2)).toEqual([
      "npm test -- notify && npm",
      "run test:twice --",
    ]);
  });

  it("are three on a card, also those of one very long word", async () => {
    const word = `echo ${"a-long-word".repeat(40)}`;
    await using _screen = await draftWith(word, { name: "edit-one" }).show({}, 1440);
    await expect.poll(onCard).not.toBeNull();
    const card = onCard()!;
    const line = Number.parseFloat(getComputedStyle(card).lineHeight);
    expect(card.clientHeight).toBeLessThan(line * 3 + 2);
    expect(card.scrollHeight).toBeGreaterThan(line * 4);
  });
});
