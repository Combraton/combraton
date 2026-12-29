// A step that lacks its words: one press lets an agent write them, and the person decides after.
import type { WorkUpdate } from "@combraton/drawing/views";
import type { Calls } from "@combraton/web";
import { bareDraft, unsaidDraft } from "@combraton/web/examples/edit.ts";
import { fails } from "@combraton/web/examples/lane.ts";
import { liveDraft } from "@combraton/web/examples/live-draft.ts";
import { writer } from "@combraton/web/examples/live-writer.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";
import { nameField } from "./stepForm";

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
function unsaid(calls: Partial<Calls> = {}, draft = unsaidDraft) {
  writer.isReady = () => new Promise((resolve) => (answer = () => resolve(undefined)));
  const asked: unknown[] = [];
  const stops: unknown[] = [];
  const server = liveDraft(draft);
  const example = liveExample(draft.workId, () => ({
    ...server,
    askForChange: (input) => {
      asked.push(input.mends);
      return server.askForChange!(input);
    },
    stopDrawing: (input) => {
      stops.push(input.seen);
      return server.stopDrawing!(input);
    },
    ...calls,
  }));
  /** What the page was told last about this work. */
  const work = () => {
    let now = draft;
    const heard = (update: WorkUpdate) => {
      if (update.type === "whole") now = update.work;
    };
    server.watchWork!({ workId: draft.workId }, heard, () => undefined)();
    return now;
  };
  return { asked, stops, work, show: () => example.show({ stepId: "build" }) };
}

const box = page.getByRole("status").filter({ hasText: "Claude Code wrote this" });
const hands = page.getByRole("textbox", { name: "What it hands on, in a few words" });
const openHands = () =>
  panel.getByText("Hands on", { exact: true }).element().closest("summary")!.click();

// A step that was just added: nothing is said in it yet, and the agent writes all of it.
const bare = () => unsaid({}, bareDraft);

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

  it("says every field that the agent wrote, and Go back empties all of them", async () => {
    await using _screen = await bare().show();
    await button("Write it for me").click();
    await expect.element(button("Stop")).toBeVisible();
    answer();
    const says =
      "It wrote the name of the step, what it is told and what it hands on. All of that was empty before. The rule passes now.";
    await expect.element(box.getByText(says)).toBeVisible();
    await button("Go back").click();
    await expect.element(told()).toHaveValue("");
    openHands();
    await expect.element(hands).toHaveValue("");
    await expect.element(nameField()).toHaveValue("");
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
    openHands();
    await hands.fill("my own words");
    answer();
    await expect.element(told()).toHaveValue(expect.stringMatching(written));
    await expect.element(hands).toHaveValue("my own words");
  });

  it("stays in a field that was empty too, and only that one is asked about", async () => {
    const { work, stops, show } = bare();
    await using _screen = await show();
    await button("Write it for me").click();
    await expect.element(button("Stop")).toBeVisible();
    openHands();
    await hands.fill("my own words");
    await aMoment();
    answer();
    await expect.element(told()).toHaveValue(expect.stringMatching(written));
    await expect.element(hands).toHaveValue("my own words");
    await expect.element(box.getByText("What it hands on", { exact: true })).toBeVisible();
    await expect.element(box.getByText("what has to change", { exact: true })).toBeVisible();
    expect(box.getByRole("term").elements()).toHaveLength(1);
    await button("Keep mine").click();
    await expect.element(button("Keep mine")).not.toBeInTheDocument();
    await expect.element(hands).toHaveValue("my own words");
    expect(work().lastChange).toBe("You kept your own words for what “Do the next part” hands on.");
    expect(stops).toEqual([{ startedAt: expect.any(String), isDrawing: false }]);
  });

  it("stands beside each field that both wrote, and all of it can be taken", async () => {
    const { work, stops, show } = bare();
    await using _screen = await show();
    await button("Write it for me").click();
    await expect.element(button("Stop")).toBeVisible();
    await told().fill("My own task");
    openHands();
    await hands.fill("my own words");
    await aMoment();
    answer();
    await expect.element(button("Take these")).toBeVisible();
    const fields = box
      .getByRole("term")
      .elements()
      .map(({ textContent }) => textContent);
    expect(fields).toEqual(["What it is told", "What it hands on"]);
    expect([text(), work().workflow?.steps.find(({ id }) => id === "build")?.name]).toEqual([
      "My own task",
      "Do the next part",
    ]);
    await button("Take these").click();
    await expect.element(told()).toHaveValue(expect.stringMatching(written));
    await expect.element(hands).toHaveValue("what has to change");
    await expect.element(button("Keep mine")).not.toBeInTheDocument();
    // The change itself has decided it.
    await expect.poll(() => work().drawnBy?.mends).toBeUndefined();
    expect(stops).toEqual([]);
    // One step back, and their own words are there again.
    await button("Undo").first().click();
    await expect.element(told()).toHaveValue("My own task");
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
