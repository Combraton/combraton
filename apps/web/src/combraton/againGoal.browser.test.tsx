// "Run it again" in a drawing of a normal chat: its goal is what was said there, and it can become another one
// while somebody reads the question. The new run gets the goal that stood there, or nothing starts.
import { CallError } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { again, aQuestion, question, run } from "./againExample";
import { untilRead } from "./pressRun";

const red = "Paint it red";
const blue = "Paint it red\n\nNo, paint it blue";
const says = (words: string) => expect.element(question.getByText(words)).toBeVisible();

/** The question of a work whose goal is "Paint it red". */
function inChat(refuses?: CallError) {
  const asked = aQuestion(refuses ? { refuses } : {});
  asked.writes(red);
  asked.live.changeWork((work) => ({ ...work, goal: red }));
  return asked;
}

describe("the goal of another run", () => {
  it("is the one that was shown, and one that the page did not hear of is shown first", async () => {
    const { live, began, writes } = inChat();
    await using _screen = await live.show(again);
    await says(red);
    await untilRead();
    writes(blue);
    await run.click();
    await says("The goal has changed since you looked at it.");
    await says(blue);
    expect(began).toMatchObject([{ goal: red }]);
    await run.click();
    await expect.poll(() => began).toMatchObject([{ goal: red }, { goal: blue }]);
  });

  it("is asked for anew once the page hears of another one", async () => {
    const { live, began, writes } = inChat();
    await using _screen = await live.show(again);
    await says(red);
    writes(blue);
    live.changeWork((work) => ({ ...work, goal: blue }));
    await says(blue);
    expect(began).toEqual([]);
  });

  it("stays the one of the press while the person answers how to prepare a folder", async () => {
    const setupNeeded = new CallError({
      reason: "setupNeeded",
      message: "Not known.",
      nextAction: "Say it.",
    });
    const { live, began, writes } = inChat(setupNeeded);
    await using _screen = await live.show(again);
    await says(red);
    await untilRead();
    await run.click();
    const answer = page.getByRole("button", { name: "Save and run" });
    await expect.element(answer).toBeVisible();
    writes(blue);
    live.changeWork((work) => ({ ...work, goal: blue }));
    await expect.element(question.getByText(blue)).toBeInTheDocument();
    await answer.click();
    await expect.poll(() => began).toMatchObject([{ goal: red }, { goal: red }]);
    await says("The goal has changed since you looked at it.");
  });
});
