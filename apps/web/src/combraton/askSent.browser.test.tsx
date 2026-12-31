// What becomes of the words to the whole workflow after Send: they are on their way, arrive, or are lost.
import { messageIdsOf } from "@combraton/drawing/workflow-chat";
import { type Calls, connectionLost, outcomeUnknown } from "@combraton/web";
import { askChat } from "@combraton/web/examples/ask.ts";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { changeAskChat } from "@combraton/web/examples/fake-workflow-chat.tsx";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { asking, box, button, person, said } from "./askExample";
import { aMoment, liveExample } from "./liveExample";

const send = button("Send");

type Asked = ReturnType<typeof asking>["asked"];

/** The last words that were sent, as the chat has them once they arrived. */
function arrived(asked: Asked) {
  const { questionId = "", words } = asked.at(-1)!;
  return person(messageIdsOf("workflow-chat:1", questionId).later, words);
}

describe("words that are on their way", () => {
  it("stand there until the chat has them, also when older lines come in above", async () => {
    const lines = [person("one", "The first question")];
    changeAskChat("ask-answers", askChat(lines));
    const live = asking("ask-answers");
    await using _screen = await live.show();
    await box.fill("The next question");
    await send.click();
    await expect.element(said("The next question")).toBeVisible();
    const older = [person("a", "Much older"), person("b", "Older"), ...lines];
    changeAskChat("ask-answers", askChat(older));
    await expect.element(said("Much older")).toBeInTheDocument();
    expect(said("The next question").elements()).toHaveLength(1);
    changeAskChat("ask-answers", askChat([...older, arrived(live.asked)]));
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
    changeAskChat("begun", askChat([arrived(live.asked)]));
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
    let ends = (_why: Error | null) => {};
    const answer = () =>
      new Promise<void>((resolve, reject) => {
        ends = (why) => (why === null ? resolve() : reject(why));
      });
    const live = asking("ask-answers", { answer });
    return { ...live, fails: (why = outcomeUnknown()) => ends(why), takes: () => ends(null) };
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
    changeAskChat("ask-answers", askChat([...lines, arrived(live.asked)]));
    await expect.element(box).toHaveValue("And then?");
    await expect.element(note).not.toBeInTheDocument();
    await expect.element(send).toBeEnabled();
    expect(live.asked).toHaveLength(1);
    await box.fill("");
  });

  it("are found in the new chat that a first question began", async () => {
    const line: { drops?: () => void; isBack?: () => void } = {};
    const { watchWork } = callsOf("ask-new");
    const asked: Asked = [];
    const askWorkflow: Calls["askWorkflow"] = (input) => {
      asked.push(input);
      return Promise.reject(outcomeUnknown());
    };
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
    changeAskChat("first", askChat([arrived(asked)]));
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
    changeAskChat("ask-answers", askChat([...lines, arrived(live.asked)]));
    live.fails();
    await expect.element(box).toHaveValue("");
  }

  it("are a new question later, also when the next try failed in the ordinary way", async () => {
    const live = losing();
    await using _screen = await live.show();
    await box.fill("Go on");
    await send.click();
    live.fails();
    await expect.element(again).toBeVisible();
    await send.click();
    await expect.poll(() => live.asked).toHaveLength(2);
    live.fails(connectionLost());
    await expect.element(note).toBeVisible();
    const first = arrived(live.asked);
    changeAskChat("ask-answers", askChat([...lines, first]));
    await expect.element(box).toHaveValue("");
    await expect.element(note).not.toBeInTheDocument();

    await box.fill("Go on");
    await send.click();
    await expect.poll(() => live.asked).toHaveLength(3);
    live.takes();
    const second = arrived(live.asked);
    expect(second.key).not.toBe(first.key);
    await expect.poll(() => said("Go on").elements()).toHaveLength(2);
    changeAskChat("ask-answers", askChat([...lines, first, second]));
    await aMoment();
    expect(said("Go on").elements()).toHaveLength(2);
  });

  it("are forgotten when the person empties the box, and the note goes too", async () => {
    const live = losing();
    await using _screen = await live.show();
    await box.fill("Go on");
    await send.click();
    live.fails();
    await expect.element(again).toBeVisible();
    await box.fill("");
    await expect.element(note).not.toBeInTheDocument();
    await box.fill("Go on");
    await send.click();
    await expect.poll(() => live.asked).toHaveLength(2);
    expect(live.asked[1]?.questionId).not.toBe(live.asked[0]?.questionId);
    live.takes();
    await expect.element(box).toHaveValue("");
  });

  it("wait with a reason when only the chat cannot be read", async () => {
    await using _screen = await losing().show();
    await box.fill("Why?");
    const failed = { ...askChat(lines), isUpToDate: false, hasFailed: true };
    changeAskChat("ask-answers", failed);
    await expect
      .element(note.getByText(/^The chat above cannot be read now\. Send is off until it can\.$/))
      .toBeVisible();
    await expect.element(send).toBeDisabled();
    changeAskChat("ask-answers", askChat(lines));
    await expect.element(note).not.toBeInTheDocument();
    await expect.element(send).toBeEnabled();
    await box.fill("");
  });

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

  it("say who answers them when another agent is chosen before they go again", async () => {
    const live = losing();
    await using _screen = await live.show();
    await box.fill("Why?");
    await send.click();
    live.fails();
    await expect.element(again).toBeVisible();
    const who = page.getByText("If they arrived before, Claude Code answers them, not Codex.");
    await expect.element(who).not.toBeInTheDocument();
    await page.getByRole("button", { name: /Opus 5\.6/ }).click();
    await page.getByRole("combobox", { name: "Who answers" }).selectOptions("Codex");
    await expect.element(who).toBeVisible();
    await box.fill("Another question");
    await expect.element(who).not.toBeInTheDocument();
    await box.fill("");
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
