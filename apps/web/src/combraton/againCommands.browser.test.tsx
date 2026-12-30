// The commands in the question "Run it again". One counts as read only when this same text was in clear
// sight for a second in this window, by the same rule as before the first run.
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { fakeTimers } from "../../test/render";
import { again, aQuestion, question, run } from "./againExample";
import { ends, isClear } from "./clearSight";
import { aSecond, goesBy, long, press } from "./oneCommand";
import { aReading } from "./pressRun";

const code = () => document.querySelector<HTMLElement>("aside [data-command] code");
const isInSight = () => {
  const text = code();
  return text !== null && ends(text).every((one) => isClear(one, text));
};
const says = (words: string | RegExp) => expect.element(question.getByText(words)).toBeVisible();
const saysNot = (words: string | RegExp) =>
  expect.element(question.getByText(words)).not.toBeInTheDocument();
const asked = /^Read this command first\. Then press Run again\.$/;

function withLong() {
  const asks = aQuestion();
  asks.says(long);
  return asks;
}

describe("a command that nobody has read here", () => {
  it.each([
    ["button", 0],
    ["button", 150],
    ["button", 400],
    ["key", 0],
    ["key", 150],
    ["key", 400],
  ] as const)("keeps two presses from starting: the %s, %i ms apart", async (by, gap) => {
    using _time = fakeTimers();
    const { began, live } = withLong();
    await using _screen = await live.show(again);
    await expect.element(run).toBeEnabled();
    await press[by]();
    await expect.poll(isInSight).toBe(true);
    goesBy(gap);
    await press[by]();
    await says(asked);
    expect(began).toHaveLength(0);
    aSecond();
    await press[by]();
    await expect.poll(() => began.length).toBe(1);
  });

  it("is to be read anew when it changes right before the press", async () => {
    using _time = fakeTimers();
    const { began, live, says: drawingSays } = withLong();
    await using _screen = await live.show(again);
    await expect.element(run).toBeEnabled();
    await expect.poll(isInSight).toBe(true);
    aSecond();
    const other = long.replace("npm test", "rm -rf reports");
    drawingSays(other);
    await expect.poll(() => code()?.textContent).toBe(other);
    await expect.element(run).toBeEnabled();
    goesBy(30);
    await press.button();
    await says(asked);
    expect(began).toHaveLength(0);
    aSecond();
    await press.button();
    await expect.poll(() => began.length).toBe(1);
  });

  it("stands open, and is said to be the same as in the last run", async () => {
    await using _screen = await aQuestion().live.show(again);
    await says("1 command. Read it before you run it.");
    await says("It is the same as in run 4.");
    expect(code()?.textContent).toBe("npm test -- notify");
    await saysNot(/You have read it/);
  });
});

describe("a command that was read in this window", () => {
  const leaveAndComeBack = async () => {
    await question.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Start again" }).click();
    await page.getByRole("button", { name: /^Run it again/ }).click();
  };

  it("is said to be read, and is there on a press", async () => {
    await using _screen = await aQuestion().live.show(again);
    await expect.element(run).toHaveAttribute("data-starts", "true");
    // What was read just now does not fold up under the eyes of the reader.
    expect(code()).not.toBeNull();
    await leaveAndComeBack();
    await says("1 command. You have read it.");
    expect(code()).toBeNull();
    await question.getByRole("button", { name: "Show it" }).click();
    expect(code()?.textContent).toBe("npm test -- notify");
  });

  it("does not count where only its first lines were in sight", async () => {
    const { began, live, says: drawingSays } = aQuestion();
    // Far more lines than the panel has room for.
    drawingSays(Array.from({ length: 300 }, (_, at) => `npm test -- part-${at}`).join(" && "));
    await using _screen = await live.show(again, 1152, 600);
    await expect.element(question.getByText(/^1 command is not the same/)).toBeVisible();
    code()!.closest("[data-command]")!.scrollIntoView();
    await aReading();
    await expect.element(run).toHaveAttribute("data-starts", "false");
    await leaveAndComeBack();
    await expect.element(run).toBeEnabled();
    await saysNot(/You have read it/);
    await run.click();
    await says(asked);
    expect(began).toHaveLength(0);
  });

  it("is still known after another page of this work", async () => {
    await using _screen = await aQuestion().live.show(again);
    await expect.element(run).toHaveAttribute("data-starts", "true");
    await page.getByRole("button", { name: "Receipt" }).click();
    await page.getByRole("button", { name: "Back to the drawing" }).click();
    await page.getByRole("button", { name: "Start again" }).click();
    await page.getByRole("button", { name: /^Run it again/ }).click();
    await says("1 command. You have read it.");
  });

  it("is not known to have been read once it is another one", async () => {
    const { began, live, says: drawingSays } = aQuestion();
    await using _screen = await live.show(again);
    await expect.element(run).toHaveAttribute("data-starts", "true");
    drawingSays("npm test -- notify refunds");
    await says("1 command is not the same as in run 4.");
    await expect.element(run).toHaveAttribute("data-starts", "false");
    await says("Before");
    await says("Now");
    expect(code()?.textContent).toBe("npm test -- notify refunds");
    expect(question.getByText("npm test -- notify", { exact: true }).elements()).toHaveLength(1);
    // Only what is new stands out.
    const bold = [...(code()?.querySelectorAll(".font-bold") ?? [])].map((one) => one.textContent);
    expect(bold).toEqual(["refunds"]);
    expect(began).toHaveLength(0);
  });
});

describe("a double click on the way there", () => {
  it("starts nothing, also when every command was read", async () => {
    const { began, live } = aQuestion();
    await using _screen = await live.show(again);
    await expect.element(run).toHaveAttribute("data-starts", "true");
    // The second click of a double click, wherever it lands.
    run.element().dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 }));
    expect(began).toHaveLength(0);
    await run.click();
    await expect.poll(() => began.length).toBe(1);
  });
});
