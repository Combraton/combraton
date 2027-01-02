// The chat about the whole workflow, as a person uses it: they ask, and one agent answers for all steps.
import { askChat } from "@combraton/web/examples/ask.ts";
import { claudeSignedOut } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { changeAskChat } from "@combraton/web/examples/fake-workflow-chat.tsx";
import { works } from "@combraton/web/examples/works.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { asking, box, button, chat, person, said } from "./askExample";
import { aMoment, liveExample } from "./liveExample";

const example = "What could this workflow miss?";

describe("before the first words", () => {
  it("an example is only written down, behind what the person typed, and is sent by the person", async () => {
    const live = asking("ask-new");
    await using _screen = await live.show();
    await expect.element(said("Ask about all seven steps at once")).toBeVisible();
    await box.fill("Tell me:");
    await button(example).click();
    await expect.element(box).toHaveValue(`Tell me:\n${example}`);
    await expect.element(box).toHaveFocus();
    expect(live.asked).toEqual([]);

    await userEvent.keyboard("{Enter}");
    await expect.element(said(/^Tell me:/)).toBeVisible();
    await expect.element(box).toHaveValue("");
    expect(live.asked).toMatchObject([{ workId: "ask-new", words: `Tell me:\n${example}` }]);
  });

  it("promises no word to the agent that draws, and no card that is not there", async () => {
    await using _screen = await liveExample("drawing").show();
    await expect.element(box).toHaveAttribute("placeholder", "Ask, or say what should change");
    await expect.element(said(/You can ask already/)).toBeVisible();
    expect(said(/choose its card/).elements()).toHaveLength(0);
  });

  it("shows who draws and what that agent looked at so far, until the drawing is there", async () => {
    const live = liveExample("drawing");
    // Wide enough for the ground beside the chat.
    await using _screen = await live.show({ whole: "chat" }, 1440);
    await expect.element(said(/draws for you, since \d\d:\d\d/)).toBeVisible();
    const looked = "It looked at the files “src/notify/send.ts” and “src/notify/queue.ts”.";
    await expect.element(said(looked)).toBeVisible();
    await expect.element(said("Drawing the workflow")).toBeVisible();
    await expect.element(page.getByText(/All cards come at once/)).toBeVisible();
    await expect.element(button("Stop drawing")).toBeVisible();
    live.changeWork((work) => ({
      ...work,
      ...works.get("draft")!,
      workId: work.workId,
    }));
    await expect.element(said("Drawing the workflow")).not.toBeInTheDocument();
  });
});

describe("the tab that opens by itself", () => {
  const isOpen = (name: string) =>
    expect
      .element(page.getByRole("tab", { name, exact: true }))
      .toHaveAttribute("aria-selected", "true");

  it.each(["edit-broken", "edit-blanks"])(
    "is the Plan for %s, which cannot run until it is mended there",
    async (name) => {
      await using _screen = await liveExample(name).show();
      await isOpen("Plan");
    },
  );

  it("stays the Plan when the last answer is in", async () => {
    // The example's own server, which keeps the answers.
    const { watchWork } = callsOf("edit-blanks");
    await using _screen = await liveExample("edit-blanks", () => ({ watchWork })).show();
    const answerTo = (question: string) => page.getByRole("textbox", { name: question });
    const off = page.getByText(/^Run is off\./);
    await expect.element(off).toBeVisible();
    await answerTo("What should be built?").fill("Add the owl");
    await answerTo("Which command proves that it works?").fill("npm test");
    await expect.element(off).not.toBeInTheDocument();
    await isOpen("Plan");
  });

  it("does not go from under somebody who writes in the box", async () => {
    const live = liveExample("ask-new");
    const breaks = () => live.changeWork((work) => ({ ...work, canRun: false }));
    {
      await using _screen = await live.show();
      await isOpen("Chat");
      breaks();
      await isOpen("Plan");
    }
    live.changeWork((work) => ({ ...work, canRun: true }));
    await using _screen = await live.show();
    await box.click();
    await userEvent.keyboard("Half a question");
    breaks();
    await aMoment();
    await isOpen("Chat");
    await expect.element(box).toHaveValue("Half a question");
    await box.fill("");
  });
});

describe("the box", () => {
  it("keeps its words while the person looks at a step, and gives them to no other box", async () => {
    await using _screen = await asking("ask-answers").show();
    await box.fill("Half a question");
    await page.getByRole("button", { name: /^Build the retry queue\. / }).click();
    await expect.element(box).not.toBeInTheDocument();
    await button(/^Back to the whole workflow/).click();
    await expect.element(box).toHaveValue("Half a question");
    await box.fill("");
  });

  it("makes a new line by Shift and Enter, and sends nothing that is empty", async () => {
    const live = asking("ask-answers");
    await using _screen = await live.show();
    await expect.element(button("Send")).toBeDisabled();
    await box.click();
    await userEvent.keyboard(" {Enter}");
    await box.fill("One");
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}two");
    await expect.element(box).toHaveValue("One\ntwo");
    expect(live.asked).toEqual([]);
    await box.fill("");
  });

  it("does not send with the Enter that ends a word of Japanese", async () => {
    const live = asking("ask-answers");
    await using _screen = await live.show();
    await box.fill("なぜ");
    const enter = (how: KeyboardEventInit) =>
      box
        .element()
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, ...how }));
    enter({ isComposing: true });
    // Safari sends it when the word is over already.
    enter({ keyCode: 229 });
    await aMoment();
    expect(live.asked).toEqual([]);
    enter({ keyCode: 13 });
    await expect.poll(() => live.asked.map(({ words }) => words)).toEqual(["なぜ"]);
  });

  it("keeps the words and says why when they could not be sent", async () => {
    const live = asking("ask-answers", {
      answer: () => Promise.reject(new Error("The server said no.")),
    });
    await using _screen = await live.show();
    await box.fill("Why?");
    await button("Send").click();
    await expect.element(page.getByRole("alert")).toBeVisible();
    await expect.element(box).toHaveValue("Why?");
    await box.fill("");
  });

  it("offers Gemini to nobody, and says why", async () => {
    await using _screen = await asking("ask-answers").show();
    await page.getByRole("button", { name: /Opus 5\.6/ }).click();
    const who = page.getByRole("combobox", { name: "Who answers" });
    await expect.element(who.getByRole("option", { name: /^Gemini/ })).toBeDisabled();
    await expect
      .element(
        page.getByText("Gemini cannot answer here yet. Nobody has checked that it only reads."),
      )
      .toBeVisible();
  });

  it("offers the efforts of the usual model, as a step does", async () => {
    await using _screen = await asking("ask-answers").show();
    await page.getByRole("button", { name: /Opus 5\.6/ }).click();
    // An agent that is chosen anew takes its usual model. This chat had one by its name.
    const who = page.getByRole("combobox", { name: "Who answers" });
    await who.selectOptions("Codex");
    await who.selectOptions("Claude Code");
    const effort = page.getByRole("combobox", { name: "Effort" });
    await expect.element(effort).toBeEnabled();
    await effort.selectOptions("High");
    await expect.element(page.getByRole("button", { name: /Opus 5\.6 High/ })).toBeVisible();
  });

  it("says that steps of other agents go on only while one is at work", async () => {
    const live = asking("ask-signed-out", { host: claudeSignedOut });
    await using _screen = await live.show();
    const goOn = page.getByText(/Steps of other agents go on\./);
    await expect.element(goOn).toBeVisible();
    // Codex is done, and only Claude Code, which is signed out, still has a step at work.
    live.change((run) => ({
      ...run,
      steps: run.steps.map((one) => (one.stepId === "errors" ? { ...one, state: "done" } : one)),
    }));
    await expect.element(goOn).not.toBeInTheDocument();
    await expect.element(page.getByText(/Your words stay in the box/)).toBeVisible();
  });

  it("says that an agent is not signed in, and lets another one answer", async () => {
    const live = asking("ask-signed-out", { host: claudeSignedOut });
    await using _screen = await live.show();
    await expect.element(page.getByText("Claude Code is not signed in")).toBeVisible();
    // The app has no list of its models now, and the name is the short one all the same.
    await expect.element(page.getByRole("button", { name: /Opus 5\.6/ })).toBeVisible();
    expect(page.getByText(/Claude Opus/).elements()).toHaveLength(0);
    await box.fill("Why?");
    await expect.element(button("Send")).toBeDisabled();
    await button("Let Codex answer here").click();
    await button("Send").click();
    await expect.poll(() => live.asked).toMatchObject([{ words: "Why?", by: { agent: "codex" } }]);
  });

  it("is not there in the archive, and a sentence says why", async () => {
    const live = liveExample("ask-archived");
    // Its run is over, so without this it opens on the result.
    await using _screen = await live.show({ whole: "chat" });
    const why = page.getByText(/This work is in the archive/);
    await expect.element(why).toBeVisible();
    expect(box.elements()).toHaveLength(0);
    // Without a chat there is nothing to begin one with either.
    live.changeWork(({ workflowChatId: _chat, ...work }) => work);
    await expect.element(said(/answers for the whole workflow/)).not.toBeInTheDocument();
    await expect.element(why).toBeVisible();
    expect(chat.getByRole("button").elements()).toHaveLength(0);
    expect(chat.element().textContent).toBe("");
  });
});

describe("an answer", () => {
  it("leads by the name of a step to its card, and tells its state now", async () => {
    await using _screen = await liveExample("ask-question").show();
    await chat.getByRole("button", { name: /^Look at sending errors ?Finished now$/ }).click();
    await expect
      .element(page.getByRole("complementary", { name: "Look at sending errors" }))
      .toBeVisible();
  });

  it("answers no question for the person, and leads to where that is done", async () => {
    const live = asking("ask-question");
    await using _screen = await live.show();
    await expect.element(said(/still waits for you\. It is answered at its step\./)).toBeVisible();
    await button("Go to the question").click();
    await expect
      .element(page.getByRole("complementary", { name: "How long to try" }))
      .toBeVisible();
    expect(live.sent).toEqual([]);
  });
});

describe("a chat with 300 lines", () => {
  it("draws only the newest, opens at its end, and brings older ones without moving what is read", async () => {
    await using _screen = await liveExample("ask-long").show();
    const last = said(/^Answer 150:/);
    await expect.element(last).toBeInViewport();
    expect(said(/^Question \d+:/).elements()).toHaveLength(20);

    const more = button("Show what was said before");
    const oldest = said(/^Question 131:/);
    await more.click();
    await expect.element(said(/^Question 111:/)).toBeInTheDocument();
    await expect.element(oldest).toBeInViewport();
  });

  it("stays where the person reads when something new comes in", async () => {
    await using _screen = await liveExample("ask-long").show();
    await expect.element(said(/^Answer 150:/)).toBeInViewport();
    chat.element().scrollTo({ top: 0 });
    await aMoment();
    const lines = Array.from({ length: 41 }, (_, at) => person(`new-${at}`, `Line ${at}`));
    changeAskChat("ask-long", askChat(lines));
    await aMoment();
    expect(chat.element().scrollTop).toBeLessThan(10);
  });
});
