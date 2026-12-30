// The same words once more: when they are the same question, and when they are a new one.
import { describe, expect, it } from "vite-plus/test";

import { askChat } from "../../examples/ask.ts";
import type { Calls } from "../calls.ts";
import { connectionLost, outcomeUnknown } from "../problems.ts";
import type { AskLine } from "./ask-chat.ts";
import { compareWithChat, sendBox, writeInBox } from "./box-store.ts";
import { asked, begins, boxOf } from "./box-testkit.tsx";

/** A server that writes a question once. `after` is what goes wrong behind the writing, one for each call. */
function keeping(...after: readonly Error[]) {
  const lines: AskLine[] = [];
  const left = [...after];
  const askWorkflow: Calls["askWorkflow"] = ({ questionId = "", words }) => {
    const line = asked(questionId, words);
    if (!lines.some(({ key }) => key === line.key)) lines.push(line);
    const why = left.shift();
    return why === undefined ? Promise.resolve({ chatId: "chat" }) : Promise.reject(why);
  };
  const send = (workId: string) => sendBox(askWorkflow, workId, begins);
  return { lines, send, compare: (workId: string) => compareWithChat(workId, askChat(lines)) };
}

const broke = new Error("It broke behind the writing.");

describe("the same words, with a server that knows each question by its id", () => {
  it.each([
    ["the server wrote them and failed at something else", [broke]],
    ["the next try failed in the ordinary way", [outcomeUnknown(), connectionLost()]],
  ])("are a new question when %s", async (workId, after) => {
    const { lines, send, compare } = keeping(...after);
    writeInBox(workId, "Go on");
    for (const _why of after) await send(workId);
    expect(boxOf(workId)).toMatchObject({ words: "Go on", tried: { isUnsure: false } });
    compare(workId);
    expect(boxOf(workId)).toMatchObject({ words: "", tried: null, problem: null });

    writeInBox(workId, "Go on");
    await send(workId);
    expect(lines).toHaveLength(2);
    compare(workId);
    expect(boxOf(workId)).toMatchObject({ words: "", sent: null });
  });

  it("are a new question when the person emptied the box", async () => {
    const { lines, send } = keeping(outcomeUnknown());
    writeInBox("emptied", "Go on");
    await send("emptied");
    writeInBox("emptied", " ");
    expect(boxOf("emptied").tried).toBeNull();
    writeInBox("emptied", "Go on");
    await send("emptied");
    expect(lines).toHaveLength(2);
  });

  it("are not kept as tried when the box was emptied while the call still ran", async () => {
    let fail: (why: Error) => void = () => undefined;
    const waits = () => new Promise<never>((_resolve, reject) => (fail = reject));
    writeInBox("emptied-early", "Go on");
    const sending = sendBox(waits, "emptied-early", begins);
    writeInBox("emptied-early", "");
    fail(broke);
    await sending;
    expect(boxOf("emptied-early")).toMatchObject({ isSending: false, tried: null, problem: null });
  });

  it("are not on their way when they go again and stood there already", async () => {
    const { lines, send, compare } = keeping(broke);
    writeInBox("there-already", "Go on");
    await send("there-already");
    await send("there-already");
    expect(lines).toHaveLength(1);
    expect(boxOf("there-already").sent).not.toBeNull();
    compare("there-already");
    expect(boxOf("there-already").sent).toBeNull();
  });
});
