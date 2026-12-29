// The chat about the whole workflow, as a person uses it: they ask, and one agent answers for all steps.
import type { AskLine, Calls, Host } from "@combraton/web";
import { askChat } from "@combraton/web/examples/ask.ts";
import { claudeSignedOut } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { changeAskChat } from "@combraton/web/examples/fake-workflow-chat.tsx";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";

const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
const box = page.getByRole("textbox", { name: "To the whole workflow" });
const chat = page.getByRole("tabpanel", { name: "Chat" });
const said = (text: string | RegExp) => chat.getByText(text);
const example = "What could this workflow miss?";

/** An example whose server keeps what is asked. `answer` is how it takes the words. */
function asking(
  name: string,
  {
    answer = async () => undefined,
    host = {},
  }: { answer?: () => Promise<unknown>; host?: Partial<Host> } = {},
) {
  const asked: Parameters<Calls["askWorkflow"]>[0][] = [];
  const askWorkflow: Calls["askWorkflow"] = async (input) => {
    asked.push(input);
    await answer();
    return { chatId: name };
  };
  const live = liveExample(name, () => ({ askWorkflow }), { host });
  return { ...live, asked };
}

const person = (key: string, text: string): AskLine => ({
  key,
  at: "2026-12-24T10:12:00.000Z",
  who: "person",
  text,
  isWaiting: false,
});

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
    const enter = (isComposing: boolean) =>
      box
        .element()
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, isComposing }));
    enter(true);
    await aMoment();
    expect(live.asked).toEqual([]);
    enter(false);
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
    await using _screen = await liveExample("ask-archived").show();
    await expect.element(page.getByText(/This work is in the archive/)).toBeVisible();
    expect(box.elements()).toHaveLength(0);
  });
});

describe("words that are on their way", () => {
  it("stand there until the chat has them, also when older lines come in above", async () => {
    const lines = [person("one", "The first question")];
    changeAskChat("ask-answers", askChat(lines));
    await using _screen = await asking("ask-answers").show();
    await box.fill("The next question");
    await button("Send").click();
    await expect.element(said("The next question")).toBeVisible();
    const older = [person("a", "Much older"), person("b", "Older"), ...lines];
    changeAskChat("ask-answers", askChat(older));
    await expect.element(said("Much older")).toBeInTheDocument();
    expect(said("The next question").elements()).toHaveLength(1);
    changeAskChat("ask-answers", askChat([...older, person("two", "The next question")]));
    await aMoment();
    expect(said("The next question").elements()).toHaveLength(1);
  });

  it("say that they wait while the agent answers something else", async () => {
    await using _screen = await liveExample("ask-answering").show();
    await expect.element(said("It answers this when the answer before it is done.")).toBeVisible();
    await expect.element(button("Stop the answer")).toBeVisible();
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
