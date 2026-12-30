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

  const again = note.getByText(
    /lost\. Your words are not in the chat above yet\. Send them again: they arrive only once\.$/,
  );
  const isOff = note.getByText(
    /lost\. Send is off until the chat above is up to date\. It comes back by itself\.$/,
  );

  // "Why?" stands in the chat already, so only a newer one tells that it arrived. The call fails when the
  // test says so: the page can notice the loss before that or after it.
  function losing() {
    changeAskChat("ask-answers", askChat(lines));
    let fails = () => {};
    const answer = () =>
      new Promise<never>((_resolve, reject) => {
        fails = () => reject(outcomeUnknown());
      });
    return { ...asking("ask-answers", { answer }), fails: () => fails() };
  }

  const drops = () => changeAskChat("ask-answers", { ...askChat(lines), isUpToDate: false });

  async function sendInVain({ fails }: { readonly fails: () => void }) {
    await box.fill("Why?");
    await send.click();
    await expect.element(button("Sending")).toBeDisabled();
    drops();
    fails();
    await expect.element(isOff).toBeVisible();
    await expect.element(send).toBeDisabled();
  }

  it("go out of the box when they arrived, and what was typed meanwhile stays", async () => {
    const live = losing();
    await using _screen = await live.show();
    await sendInVain(live);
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
    await expect.element(isOff).toBeVisible();
    changeAskChat("first", askChat([person("first", "The first question")]));
    line.isBack?.();
    await expect.element(said("The first question")).toBeVisible();
    await expect.element(box).toHaveValue("");
    await expect.element(note).not.toBeInTheDocument();
  });

  /** Presses Send once more, and expects the same words with the same id. */
  async function sendsAgain(live: ReturnType<typeof losing>) {
    await expect.element(again).toBeVisible();
    await expect.element(box).toHaveValue("Why?");
    await send.click();
    await expect.poll(() => live.asked).toHaveLength(2);
    const [first, second] = live.asked;
    expect(second).toEqual(first);
    expect(first?.questionId).toHaveLength(36);
    changeAskChat("ask-answers", askChat([...lines, person("two", "Why?")]));
    live.fails();
    await expect.element(box).toHaveValue("");
  }

  it("go again with the same id when the page noticed the loss before the call failed", async () => {
    const live = losing();
    await using _screen = await live.show();
    await sendInVain(live);
    changeAskChat("ask-answers", askChat(lines));
    await sendsAgain(live);
  });

  it("go again with the same id when the page noticed the loss after the call failed", async () => {
    const live = losing();
    await using _screen = await live.show();
    await box.fill("Why?");
    await send.click();
    live.fails();
    // Nothing on the page says yet that the connection is gone, and to send them twice does no harm.
    await expect.element(again).toBeVisible();
    await expect.element(send).toBeEnabled();
    drops();
    await expect.element(isOff).toBeVisible();
    await expect.element(send).toBeDisabled();
    changeAskChat("ask-answers", askChat(lines));
    await sendsAgain(live);
  });

  it("wait for the chat, also when nothing was sent yet", async () => {
    await using _screen = await losing().show();
    await box.fill("Why?");
    await expect.element(send).toBeEnabled();
    drops();
    await expect.element(send).toBeDisabled();
    await expect.element(note).not.toBeInTheDocument();
    changeAskChat("ask-answers", askChat(lines));
    await expect.element(send).toBeEnabled();
    await box.fill("");
  });
});
