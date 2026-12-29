// What becomes of the words to the whole workflow after Send: they are on their way, arrive, or are lost.
import { type Calls, connectionLost, outcomeUnknown } from "@combraton/web";
import { askChat } from "@combraton/web/examples/ask.ts";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { changeAskChat } from "@combraton/web/examples/fake-workflow-chat.tsx";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { asking, box, button, person, said } from "./askExample";
import { aMoment, liveExample } from "./liveExample";

const send = button("Send");

describe("words that are on their way", () => {
  it("stand there until the chat has them, also when older lines come in above", async () => {
    const lines = [person("one", "The first question")];
    changeAskChat("ask-answers", askChat(lines));
    await using _screen = await asking("ask-answers").show();
    await box.fill("The next question");
    await send.click();
    await expect.element(said("The next question")).toBeVisible();
    const older = [person("a", "Much older"), person("b", "Older"), ...lines];
    changeAskChat("ask-answers", askChat(older));
    await expect.element(said("Much older")).toBeInTheDocument();
    expect(said("The next question").elements()).toHaveLength(1);
    changeAskChat("ask-answers", askChat([...older, person("two", "The next question")]));
    await aMoment();
    expect(said("The next question").elements()).toHaveLength(1);
  });

  it("are not on their way any more when their chat was deleted", async () => {
    const live = asking("ask-new");
    await using _screen = await live.show();
    await box.fill("The very first question");
    await send.click();
    const first = said("The very first question");
    await expect.element(first).toBeVisible();
    changeAskChat("begun", askChat([person("first", "The very first question")]));
    live.changeWork((work) => ({ ...work, workflowChatId: "begun" }));
    await expect.element(first).toBeVisible();
    changeAskChat("begun", null);
    await expect.element(first).not.toBeInTheDocument();
    await expect.element(button("What could this workflow miss?")).toBeVisible();
  });

  it("say that they wait while the agent answers something else", async () => {
    await using _screen = await liveExample("ask-answering").show();
    await expect.element(said("It answers this when the answer before it is done.")).toBeVisible();
    await expect.element(button("Stop the answer")).toBeVisible();
  });
});

describe("words whose answer was lost with the connection", () => {
  const lines = [person("one", "Why?")];
  const note = page.getByRole("alert");

  // "Why?" stands in the chat already, so only a newer one tells that it arrived.
  function losing() {
    changeAskChat("ask-answers", askChat(lines));
    return asking("ask-answers", { answer: () => Promise.reject(outcomeUnknown()) });
  }

  async function sendInVain() {
    await box.fill("Why?");
    await send.click();
    await expect.element(note.getByText(/Send is off until the chat above shows/)).toBeVisible();
    await expect.element(send).toBeDisabled();
    changeAskChat("ask-answers", { ...askChat(lines), isUpToDate: false });
    await aMoment();
    await expect.element(send).toBeDisabled();
  }

  it("go out of the box when they arrived, and what was typed meanwhile stays", async () => {
    const live = losing();
    await using _screen = await live.show();
    await sendInVain();
    await box.fill("Why? And then?");
    await userEvent.keyboard("{Enter}");
    changeAskChat("ask-answers", askChat([...lines, person("two", "Why?")]));
    await expect.element(box).toHaveValue("And then?");
    await expect.element(note).not.toBeInTheDocument();
    await expect.element(send).toBeEnabled();
    expect(live.asked).toHaveLength(1);
    await box.fill("");
  });

  it("are found in the new chat that a first question began", async () => {
    const line: { drops?: () => void; isBack?: () => void } = {};
    const { watchWork } = callsOf("ask-new");
    const askWorkflow = () => Promise.reject(outcomeUnknown());
    const watched: Calls["watchWork"] = (input, onUpdate, onProblem) => {
      line.drops = () => onProblem(connectionLost());
      const withChat = (update: Parameters<typeof onUpdate>[0]) =>
        update.type === "whole" &&
        onUpdate({ ...update, work: { ...update.work, workflowChatId: "first" } });
      line.isBack = () => void watchWork(input, withChat, onProblem);
      return watchWork(input, onUpdate, onProblem);
    };
    const live = liveExample("ask-new", () => ({ askWorkflow, watchWork: watched }));
    await using _screen = await live.show();
    await box.fill("The first question");
    await send.click();
    line.drops?.();
    await expect.element(note.getByText(/Send is off until/)).toBeVisible();
    changeAskChat("first", askChat([person("first", "The first question")]));
    line.isBack?.();
    await expect.element(said("The first question")).toBeVisible();
    await expect.element(box).toHaveValue("");
    await expect.element(note).not.toBeInTheDocument();
  });

  it("can be sent again when the chat was read and does not have them", async () => {
    const live = losing();
    await using _screen = await live.show();
    await sendInVain();
    changeAskChat("ask-answers", askChat(lines));
    await expect.element(note.getByText(/so they did not arrive\. You can send/)).toBeVisible();
    await expect.element(box).toHaveValue("Why?");
    await send.click();
    await expect.poll(() => live.asked).toHaveLength(2);
    changeAskChat("ask-answers", askChat([...lines, person("two", "Why?")]));
    await expect.element(box).toHaveValue("");
  });
});
