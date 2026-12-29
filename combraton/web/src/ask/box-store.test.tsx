// What is in the box of a workflow's chat: no words are lost, and none are sent twice.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import type { Calls } from "../calls.ts";
import { outcomeUnknown } from "../problems.ts";
import type { AskLine } from "./ask-chat.ts";
import {
  addToBox,
  chooseAnswerer,
  compareWithChat,
  reopenBox,
  sendBox,
  useBox,
  writeInBox,
} from "./box-store.ts";

type Box = ReturnType<typeof useBox>;

const at = "2026-12-24T10:12:00.000Z";
const person = (key: string, text: string): AskLine => ({
  key,
  at,
  who: "person",
  text,
  isWaiting: false,
});

/** What the box of this work has now. */
function boxOf(workId: string): Box {
  const seen: Box[] = [];
  const Look = () => {
    seen.push(useBox(workId));
    return null;
  };
  renderToStaticMarkup(<Look />);
  return seen[0]!;
}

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

const begins = { first: null, after: null };

describe("the box of a workflow's chat", () => {
  it("is empty again when the server has the words, and sends them once", async () => {
    const { sent, askWorkflow, takes } = slowServer();
    writeInBox("once", " Why? ");
    const sending = sendBox(askWorkflow, "once", begins);
    void sendBox(askWorkflow, "once", begins);
    expect(boxOf("once")).toMatchObject({ words: " Why? ", isSending: true });
    takes();
    await sending;
    expect(sent).toEqual([{ workId: "once", words: "Why?", by: null }]);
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
    const { askWorkflow, takes } = slowServer();
    takes();
    writeInBox("there", "Why?");
    await sendBox(askWorkflow, "there", begins);
    compareWithChat("there", { lines: [], isOld: false });
    expect(boxOf("there").sent).toEqual({ text: "Why?", after: null });
    compareWithChat("there", { lines: [person("one", "Why?")], isOld: false });
    expect(boxOf("there").sent).toBeNull();
  });
});

describe("words whose answer was lost with the connection", () => {
  const before = person("before", "Why?");

  /** Sends "Why?" behind another "Why?", and the connection goes before the answer. */
  async function loses(workId: string) {
    const { askWorkflow, refuses } = slowServer();
    writeInBox(workId, "Why? ");
    const sending = sendBox(askWorkflow, workId, { first: null, after: "before" });
    refuses(outcomeUnknown());
    await sending;
    expect(boxOf(workId)).toMatchObject({ words: "Why? ", problem: null, sent: null });
    // What the chat showed before the loss proves nothing.
    compareWithChat(workId, { lines: [before], isOld: false });
    expect(boxOf(workId).unsure).toEqual({ text: "Why?", after: "before", chat: "asBefore" });
    compareWithChat(workId, { lines: [before], isOld: true });
  }

  it("go out of the box when they arrived", async () => {
    await loses("arrived");
    compareWithChat("arrived", { lines: [before, person("new", "Why?")], isOld: false });
    expect(boxOf("arrived")).toMatchObject({ words: "", unsure: null });
  });

  it("go alone when the person typed on meanwhile", async () => {
    await loses("typed-on");
    writeInBox("typed-on", "Why? And who says so?");
    compareWithChat("typed-on", { lines: [before, person("new", "Why?")], isOld: false });
    expect(boxOf("typed-on")).toMatchObject({ words: "And who says so?", unsure: null });

    await loses("changed");
    writeInBox("changed", "Why?? Nobody knows.");
    compareWithChat("changed", { lines: [before, person("new", "Why?")], isOld: false });
    expect(boxOf("changed")).toMatchObject({ words: "Why?? Nobody knows.", unsure: null });
  });

  it("stay when the chat was read again without them, and go when they come late", async () => {
    await loses("late");
    compareWithChat("late", { lines: [before], isOld: false });
    expect(boxOf("late")).toMatchObject({ words: "Why? ", unsure: { chat: "read" } });
    compareWithChat("late", { lines: [before, person("new", "Why?")], isOld: false });
    expect(boxOf("late")).toMatchObject({ words: "", unsure: null });
  });

  it("are looked for in the chat that a box finds when it opens anew", async () => {
    await loses("reopened");
    compareWithChat("reopened", { lines: [before], isOld: false });
    reopenBox("reopened");
    expect(boxOf("reopened").unsure?.chat).toBe("old");
    compareWithChat("reopened", { lines: [before], isOld: false });
    expect(boxOf("reopened").unsure?.chat).toBe("read");
  });
});
