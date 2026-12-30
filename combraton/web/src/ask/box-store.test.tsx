// What is in the box of a workflow's chat: no words are lost, and none are sent twice.
import { describe, expect, it } from "vite-plus/test";

import { askChat } from "../../examples/ask.ts";
import type { Calls } from "../calls.ts";
import { outcomeUnknown } from "../problems.ts";
import { addToBox, chooseAnswerer, compareWithChat, sendBox, writeInBox } from "./box-store.ts";
import { asked, begins, boxOf, person } from "./box-testkit.tsx";

/** A server that answers only when the test lets it. */
function slowServer() {
  const sent: Parameters<Calls["askWorkflow"]>[0][] = [];
  let takes = () => {};
  let refuses = (_why: Error) => {};
  const answer = new Promise<{ chatId: string }>((resolve, reject) => {
    takes = () => resolve({ chatId: "chat" });
    refuses = reject;
  });
  const askWorkflow: Calls["askWorkflow"] = (input) => {
    sent.push(input);
    return answer;
  };
  return { sent, askWorkflow, takes, refuses };
}

describe("the box of a workflow's chat", () => {
  it("is empty again when the server has the words, and sends them once", async () => {
    const { sent, askWorkflow, takes } = slowServer();
    writeInBox("once", " Why? ");
    const sending = sendBox(askWorkflow, "once", begins);
    void sendBox(askWorkflow, "once", begins);
    expect(boxOf("once")).toMatchObject({ words: " Why? ", isSending: true });
    takes();
    await sending;
    expect(sent).toMatchObject([{ workId: "once", words: "Why?", by: null }]);
    expect(boxOf("once")).toMatchObject({
      words: "",
      isSending: false,
      sent: { text: "Why?", after: null },
    });
  });

  it("keeps what came in while the words were on their way", async () => {
    const { askWorkflow, takes } = slowServer();
    writeInBox("behind", "Why?");
    const sending = sendBox(askWorkflow, "behind", begins);
    addToBox("behind", "What could this workflow miss?");
    takes();
    await sending;
    expect(boxOf("behind").words).toBe("What could this workflow miss?");

    const other = slowServer();
    const again = sendBox(other.askWorkflow, "behind", begins);
    writeInBox("behind", "Something else");
    other.takes();
    await again;
    expect(boxOf("behind").words).toBe("Something else");
  });

  it("keeps the words and says why when they could not be sent", async () => {
    const { askWorkflow, refuses } = slowServer();
    writeInBox("fails", "Why?");
    const sending = sendBox(askWorkflow, "fails", begins);
    refuses(new Error("No connection."));
    await sending;
    expect(boxOf("fails")).toMatchObject({ words: "Why?", isSending: false, sent: null });
    expect(boxOf("fails").problem).not.toBeNull();
  });

  it("sends no word twice when an example comes in behind words with a space at their end", async () => {
    const { askWorkflow, takes } = slowServer();
    writeInBox("space", "Why so many steps? ");
    const sending = sendBox(askWorkflow, "space", begins);
    addToBox("space", "What could this workflow miss?");
    takes();
    await sending;
    expect(boxOf("space").words).toBe("What could this workflow miss?");
  });

  it("puts an example behind what the person typed, and only once", () => {
    addToBox("example", "What could this workflow miss?");
    expect(boxOf("example").words).toBe("What could this workflow miss?");
    writeInBox("example", "Is it true that ");
    addToBox("example", "What could this workflow miss?");
    addToBox("example", "What could this workflow miss?");
    expect(boxOf("example").words).toBe("Is it true that\nWhat could this workflow miss?");
  });

  it("begins a question once, however often its button is pressed", () => {
    addToBox("begins", "About the result: ");
    addToBox("begins", "About the result: ");
    expect(boxOf("begins").words).toBe("About the result: ");
  });

  it("belongs to one piece of work", () => {
    writeInBox("one", "Only for one");
    expect(boxOf("other").words).toBe("");
  });

  it("sends whom the person chose, and else who would answer first", async () => {
    const { sent, askWorkflow, takes } = slowServer();
    takes();
    const claude = { agent: "claude", model: "claude-opus-5-6", effort: null } as const;
    writeInBox("who", "Why?");
    await sendBox(askWorkflow, "who", { first: claude, after: null });
    chooseAnswerer("who", { agent: "codex", model: null, effort: "high" });
    writeInBox("who", "And now?");
    await sendBox(askWorkflow, "who", { first: null, after: "why" });
    expect(sent.map(({ by }) => by)).toEqual([
      { agent: "claude", model: "claude-opus-5-6" },
      { agent: "codex", model: null, effort: "high" },
    ]);
  });

  it("knows no words on their way any more once the chat has them", async () => {
    const { sent, askWorkflow, takes } = slowServer();
    takes();
    writeInBox("there", "Why?");
    await sendBox(askWorkflow, "there", begins);
    const { questionId = "" } = sent[0] ?? {};
    // Another window asked the same meanwhile.
    compareWithChat("there", askChat([person("one", "Why?")]));
    expect(boxOf("there").sent).toEqual({ questionId, text: "Why?", after: null });
    compareWithChat("there", askChat([asked(questionId, "Why?")]));
    expect(boxOf("there").sent).toBeNull();
  });

  it("knows no words on their way any more once their chat was deleted", async () => {
    const { askWorkflow, takes } = slowServer();
    takes();
    writeInBox("deleted", "Why?");
    await sendBox(askWorkflow, "deleted", { first: null, after: "before" });
    compareWithChat("deleted", { ...askChat([]), isLoaded: false });
    expect(boxOf("deleted").sent).not.toBeNull();
    compareWithChat("deleted", null);
    expect(boxOf("deleted").sent).toBeNull();
  });
});

describe("words whose answer was lost with the connection", () => {
  const before = person("before", "Why?");

  /** Sends "Why?" behind another "Why?", and the connection goes before the answer. */
  async function loses(workId: string) {
    const { sent, askWorkflow, refuses } = slowServer();
    writeInBox(workId, "Why? ");
    const sending = sendBox(askWorkflow, workId, { first: null, after: "before" });
    refuses(outcomeUnknown());
    await sending;
    const { questionId = "" } = sent[0] ?? {};
    expect(boxOf(workId)).toMatchObject({ words: "Why? ", problem: null, sent: null });
    // The older "Why?" does not tell that this one arrived.
    compareWithChat(workId, askChat([before]));
    const tried = { questionId, text: "Why?", after: "before", isUnsure: true, agents: [] };
    expect(boxOf(workId).tried).toEqual(tried);
    return askChat([before, asked(questionId, "Why?")]);
  }

  it("go out of the box when they arrived", async () => {
    compareWithChat("arrived", await loses("arrived"));
    expect(boxOf("arrived")).toMatchObject({ words: "", tried: null });
  });

  it("go alone when the person typed on meanwhile", async () => {
    const chat = await loses("typed-on");
    writeInBox("typed-on", "Why? And who says so?");
    compareWithChat("typed-on", chat);
    expect(boxOf("typed-on")).toMatchObject({ words: "And who says so?", tried: null });

    const other = await loses("changed");
    writeInBox("changed", "Why?? Nobody knows.");
    compareWithChat("changed", other);
    expect(boxOf("changed")).toMatchObject({ words: "Why?? Nobody knows.", tried: null });
  });

  it("stay while the chat does not have them, and go when they come late", async () => {
    const chat = await loses("late");
    // The same words from another window are another question.
    compareWithChat("late", askChat([before, person("workflow-question:1:other", "Why?")]));
    expect(boxOf("late")).toMatchObject({ words: "Why? ", tried: { isUnsure: true } });
    compareWithChat("late", chat);
    expect(boxOf("late")).toMatchObject({ words: "", tried: null });
  });
});

describe("the id of the words that are sent", () => {
  /** Sends these words, and gives the id that they went out with. */
  async function idOf(workId: string, text: string, why: Error | null = null) {
    const { sent, askWorkflow, takes, refuses } = slowServer();
    writeInBox(workId, text);
    const sending = sendBox(askWorkflow, workId, begins);
    if (why === null) takes();
    else refuses(why);
    await sending;
    return sent[0]?.questionId;
  }

  it("has the form that the server takes", async () => {
    const form = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(await idOf("form", "Why?")).toMatch(form);
  });

  it.each([outcomeUnknown(), new Error("It broke behind the writing.")])(
    "is the same one when the same words go again after: %s",
    async (why) => {
      const workId = `again ${why.message}`;
      const first = await idOf(workId, "Why?", why);
      expect(await idOf(workId, " Why? ", why)).toBe(first);
      expect(await idOf(workId, "Why?")).toBe(first);
    },
  );

  it("is another one for other words, and for the same ones once they arrived", async () => {
    const lost = await idOf("another", "Why?", outcomeUnknown());
    const other = await idOf("another", "And who?");
    const once = await idOf("another", "Why?");
    const twice = await idOf("another", "Why?");
    expect(new Set([lost, other, once, twice]).size).toBe(4);
  });
});
