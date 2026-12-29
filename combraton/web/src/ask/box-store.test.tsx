// What is in the box of a workflow's chat: no words are lost, and none are sent twice.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import type { Calls } from "../calls.ts";
import { addToBox, chooseAnswerer, sendBox, useBox, writeInBox } from "./box-store.ts";

type Box = ReturnType<typeof useBox>;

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
});
