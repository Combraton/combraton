// A question of an agent in a message, and what words in reply to a question mean.
import type { OpenRequest } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { waitingOf } from "../src/wanted.ts";
import { question, workWith } from "./examples.ts";

const only = (request: OpenRequest) => {
  const [waiting] = waitingOf(workWith({ state: "needsYou", requests: [request] }));
  if (!waiting) throw new Error("Nothing waits.");
  return waiting;
};
const asked = {
  kind: "agentQuestion",
  requestId: "request-3",
  stepId: "build",
  chatId: "chat-1",
  title: "Which database do you use?",
} as const;
const about = "It is there already.";
const answers = [{ say: "Postgres (Recommended)", about }, { say: "SQLite" }];
const input = (answer: object) => ({
  call: "answer",
  input: { runId: "run-1", requestId: "request-3", answer },
});

describe("a question of an agent", () => {
  it("has no buttons when it is answered in its chat", () => {
    const waiting = only(asked);
    expect(waiting.shown.text).toBe(
      "Mend the login\n“Build it” asks you: Which database do you use?\n\nAnswer it in its chat in Combraton.",
    );
    expect([waiting.buttons, waiting.withWords]).toEqual([[], null]);
  });

  it("has a button for each answer, with what the agent says of it", () => {
    const { shown, buttons, withWords } = only({ ...asked, answers, canSay: true });
    expect(shown.text).toBe(
      "Mend the login\n“Build it” asks you: Which database do you use?\n\n1. Postgres (suggested): It is there already.\n2. SQLite\n\nOr reply to this message with your own answer.",
    );
    expect(buttons.map(({ label }) => label)).toEqual(["Postgres (suggested)", "SQLite"]);
    expect(buttons[0]?.does).toEqual({
      decision: input({ kind: "choose", index: 0 }),
      did: "chose “Postgres”",
    });
    expect(withWords?.("MySQL")).toEqual({
      decision: input({ kind: "say", text: "MySQL" }),
      did: "said “MySQL”",
    });
  });

  it("takes no words when the agent does not, and writes out what hides", () => {
    const hidden = { ...asked, title: "Which\u202E one?", answers: [{ say: "a\u200Bb" }] };
    const { shown, buttons, withWords } = only(hidden);
    expect(shown.text).toMatch(/asks you: Which<U\+202E> one\?$/);
    expect(buttons.map(({ label }) => label)).toEqual(["a<U+200B>b"]);
    expect(withWords).toBeNull();
  });

  // What stands at the end is what matters most, and the message would be cut before it.
  const end = "Then DELETE the old table.";
  const drawn = { kind: "question", requestId: "r", stepId: "ask", canSendBack: true } as const;
  const both = [
    { say: "Yes", then: "continue" },
    { say: "No", then: "end" },
  ] as const;
  it.each<[string, OpenRequest]>([
    [
      "what it says of an answer",
      { ...asked, answers: [{ say: "Yes", about: `${"x".repeat(4000)} ${end}` }] },
    ],
    ["an answer", { ...asked, answers: [{ say: `${"x".repeat(4000)} ${end}` }, { say: "No" }] }],
    ["the question", { ...asked, title: `${"x".repeat(4100)} ${end}`, answers }],
    ["a question of the drawing", { ...drawn, title: `${"x".repeat(4100)} ${end}`, answers: both }],
  ])("has no buttons and takes no words when %s does not fit whole", (_what, request) => {
    const { shown, buttons, withWords } = only({ ...request, canSay: true } as OpenRequest);
    expect([buttons, withWords]).toEqual([[], null]);
    expect(shown.text).toMatch(/too long for a message\. Answer it in the app\.$/);
    expect(shown.text.length).toBeLessThanOrEqual(4096);
  });

  it("writes out a long answer to its end above its button", () => {
    const long = `${"x".repeat(344)} ${end}`;
    const { shown, buttons } = only({ ...asked, answers: [{ say: long }, { say: "No" }] });
    expect(shown.text).toContain(`1. ${long}\n2. No`);
    expect(buttons.map(({ label }) => label)).toEqual(["1", "2"]);
  });
});

describe("words in reply to a question of the drawing", () => {
  const drawn = question as Extract<OpenRequest, { kind: "question" }>;

  it("go back as a note where an agent worked before it, as the message says", () => {
    const { shown, withWords } = only({ ...drawn, canSay: true });
    expect(shown.text).toContain("your words go back with it as a note.");
    expect(withWords?.("No")).toMatchObject({ did: "sent it back: “No”" });
  });

  it("are the answer where nothing can go back", () => {
    const { shown, withWords } = only({ ...drawn, canSendBack: false, canSay: true });
    expect(shown.text).toMatch(
      /Or reply to this message with your own answer\. The work goes on with your words\. To end it, use “Stop here”\.$/,
    );
    expect(withWords?.("Later")).toMatchObject({ did: "said “Later”" });
    expect(only({ ...drawn, canSendBack: false }).withWords).toBeNull();
  });

  it.each([true, false])("are the ready answer whose words they are (note: %s)", (canSendBack) => {
    const { withWords, buttons } = only({ ...drawn, canSendBack, canSay: true });
    expect(withWords?.("stop here.")).toEqual(buttons[1]?.does);
  });
});
