// Which step gets the note that a person gives to a question of the drawing.
import { describe, expect, it } from "vite-plus/test";

import { readHistory } from "../src/history.ts";
import type { RunEvent, RunInput } from "../src/index.ts";
import { nextMove } from "../src/next-move.ts";
import { agent, did, numbered, question, runOf } from "./drawings.ts";

const note = "Name the birds";
const about = { stepId: "ask", requestId: "r" };
const sendsBack: readonly RunEvent[] = [
  { type: "stepStarted", stepId: "ask", round: 1, chatId: null, brief: null, filesBefore: null },
  { type: "asked", ...about },
  { type: "answered", ...about, answer: { kind: "sendBack", note } },
];
const goesTo = (input: RunInput, ...before: readonly RunEvent[]) => {
  const move = nextMove(input, readHistory(input, numbered([...before, ...sendsBack])));
  return move.type === "sendBack" ? move.events.map(({ to }) => to) : move.type;
};

describe("a note to a question after a chat and an agent of the run", () => {
  const steps = [agent("chat"), agent("build"), question("ask", ["chat", "build"])];
  const done = { stepId: "chat", result: "Done", said: "", chatId: "a chat" };
  const inChat = { ...runOf(steps), reused: [{ ...done, inChat: true }] };

  it("goes to the agent, and not to the chat that the work began in", () => {
    expect(goesTo(inChat, ...did("build"))).toEqual(["build"]);
  });

  it("goes to the step of the chat once an agent did it, in this run or on a first path", () => {
    const back = { type: "sentBack", from: "ask", to: "chat", round: 1, note } as const;
    const anew = [...did("build"), back, ...did("chat"), ...did("build", 2)];
    expect(goesTo(inChat, ...anew)).toEqual(["chat"]);
    expect(goesTo({ ...inChat, reused: [done] }, ...did("build"))).toEqual(["chat"]);
  });
});
