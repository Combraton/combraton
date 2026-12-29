// A step that lacks its words: one press lets an agent write them, and the person decides after.
import type { Calls } from "@combraton/web";
import { unsaidDraft } from "@combraton/web/examples/edit.ts";
import { fails } from "@combraton/web/examples/lane.ts";
import { liveDraft } from "@combraton/web/examples/live-draft.ts";
import { writer } from "@combraton/web/examples/live-writer.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";

const button = (name: string) => page.getByRole("button", { name, exact: true });
const panel = page.getByRole("complementary");
const told = () => page.getByRole("textbox", { name: "What it is told" });
const text = () => (told().element() as HTMLTextAreaElement).value;
const cardText = (stepId: string) =>
  document.querySelector<HTMLElement>(`[data-step="${stepId}"]`)!.textContent;
const written = /^Read what the steps before hand on\./;

/** Lets the agent hand in its words. */
let answer: () => void = () => undefined;

// A drawing of its own for each test, whose server counts how often an agent was asked. The agent is
// as slow as the test wants.
function unsaid(calls: Partial<Calls> = {}) {
  writer.isReady = () => new Promise((resolve) => (answer = () => resolve(undefined)));
  const asked: unknown[] = [];
  const server = liveDraft(unsaidDraft);
  const example = liveExample("edit-unsaid", () => ({
    ...server,
    askForChange: (input) => {
      asked.push(input.mends);
      return server.askForChange!(input);
    },
    ...calls,
  }));
  return { asked, show: () => example.show({ stepId: "build" }) };
}

describe("a step that does not say what to do", () => {
  it("says so at its place and on its card, and has one button for it", async () => {
    const { asked, show } = unsaid();
    await using _screen = await show();
    await expect
      .element(panel.getByText("This step does not say what the agent should do"))
      .toBeVisible();
    expect(cardText("build")).toContain("Does not say what to do");
    expect(cardText("tests")).toContain("Has no command");
    await button("Write it for me").dblClick();
    await expect.element(panel.getByText("Claude Code is writing it")).toBeVisible();
    await expect.element(button("Write it for me")).not.toBeInTheDocument();
    expect(cardText("build")).toContain("Being written");
    expect(asked).toEqual([{ stepId: "build" }]);
  });

  it("gets the words of the agent, which stay with Keep it", async () => {
    await using _screen = await unsaid().show();
    await button("Write it for me").click();
    await expect.element(button("Stop")).toBeVisible();
    answer();
    await expect.element(told()).toHaveValue(expect.stringMatching(written));
    await expect.element(panel.getByText("Claude Code wrote this for you")).toBeVisible();
    await button("Keep it").click();
    await expect.element(button("Go back")).not.toBeInTheDocument();
    expect(text()).toMatch(written);
  });

  it("is empty again after Go back, and also after Undo", async () => {
    await using _screen = await unsaid().show();
    for (const back of ["Go back", "Undo"]) {
      await button("Write it for me").click();
      await expect.element(button("Stop")).toBeVisible();
      answer();
      await expect.element(told()).toHaveValue(expect.stringMatching(written));
      await button(back).click();
      await expect.element(told()).toHaveValue("");
      await expect.element(button("Write it for me")).toBeVisible();
    }
  });

  it("can be written again after the agent was stopped", async () => {
    await using _screen = await unsaid().show();
    await button("Write it for me").click();
    await button("Stop").click();
    answer();
    await expect.element(button("Write it for me")).toBeEnabled();
    await aMoment();
    expect(text()).toBe("");
  });

  it("says at its place why the server refused", async () => {
    const askForChange = fails("This work is running.", "Wait until it ends.", "notNow");
    await using _screen = await unsaid({ askForChange }).show();
    await button("Write it for me").click();
    await expect.element(panel.getByText(/This work is running\./)).toBeVisible();
    await expect.element(button("Write it for me")).toBeEnabled();
  });
});

describe("what the person types while an agent writes", () => {
  it("stays in another field, and the words of the agent come beside it", async () => {
    await using _screen = await unsaid().show();
    await button("Write it for me").click();
    await expect.element(button("Stop")).toBeVisible();
    panel.getByText("Hands on", { exact: true }).element().closest("summary")!.click();
    const hands = page.getByRole("textbox", { name: "What it hands on, in a few words" });
    await hands.fill("my own words");
    answer();
    await expect.element(told()).toHaveValue(expect.stringMatching(written));
    await expect.element(hands).toHaveValue("my own words");
  });

  it.each([
    ["Keep mine", /^My own task$/],
    ["Take this one", written],
  ])("stays in the same field, and “%s” decides", async (choice, stays) => {
    await using _screen = await unsaid().show();
    await button("Write it for me").click();
    await expect.element(button("Stop")).toBeVisible();
    await told().click();
    await userEvent.keyboard("My own task");
    await aMoment();
    answer();
    await expect
      .element(panel.getByText("Claude Code wrote this while you wrote too"))
      .toBeVisible();
    expect(text()).toBe("My own task");
    expect(cardText("build")).toContain("Say which words stay");
    await button(choice).click();
    await expect.element(button("Keep mine")).not.toBeInTheDocument();
    expect(text()).toMatch(stays);
  });

  it("is still there when the last letters were not saved yet", async () => {
    await using _screen = await unsaid().show();
    await button("Write it for me").click();
    await expect.element(button("Stop")).toBeVisible();
    await told().click();
    await userEvent.keyboard("My own task");
    answer();
    await aMoment();
    await aMoment();
    expect(text()).toBe("My own task");
  });
});
