// The examples of the chat about a whole workflow: before the first words, with answers, and with
// something in its way.
import type { WorkView } from "@combraton/drawing/views";

import type { AskChat, AskLine } from "../src/index.ts";
import type { Lane } from "./lane.ts";
import { decided, proposed } from "./proposals.ts";
import { asksQuestion } from "./questions.ts";
import { done, minute, runAt, step, work } from "./story.ts";

const readers = runAt("Claude Code and Codex are reading.", [
  step("read", "working", { line: "Reading send.ts" }),
  step("errors", "working", { line: "Reading the log of December" }),
]);

// No two questions have the same id: by it the page keeps what is written to one.
const asksHere = {
  ...asksQuestion,
  requests: asksQuestion.requests.map((one) => ({ ...one, requestId: "request-ask" })),
};

const by = { agent: "claude", model: "claude-opus-5-6", effort: "medium" } as const;

const person = (key: string, at: number, text: string, isWaiting = false): AskLine => ({
  key,
  at: minute(at),
  who: "person",
  text,
  isWaiting,
});

const answer = (
  key: string,
  at: number,
  text: string,
  lookedAt: Extract<AskLine, { who: "agent" }>["lookedAt"] = [],
): AskLine => ({
  key,
  at: minute(at),
  who: "agent",
  agent: "claude",
  text,
  answers: key,
  lookedAt,
});

const why = [
  person("why", 5, "Why is the part with the errors taking so long?"),
  answer(
    "because",
    6,
    "“Look at sending errors” has more to read. The log is in three parts, and Codex has read two of them.\n\n“Read how sending works” began at the same time. It is still at work too.\n\n“Plan the retry rules” starts when both are done. Nothing waits for you.",
    [
      { what: "chat", stepId: "errors" },
      { what: "chat", stepId: "read" },
    ],
  ),
];

const twice = [
  ...why,
  person("unclear", 7, "And what happens when the review finds something?"),
  answer(
    "back",
    8,
    "Then “Review the change” sends it back to “Build the retry queue”, at most 2 times. After that the run stops and asks you.",
    [{ what: "drawing" }],
  ),
];

const long = Array.from({ length: 150 }, (_, at) => [
  person(`asked-${at}`, 5, `Question ${at + 1}: what does “Plan the retry rules” wait for?`),
  answer(`said-${at}`, 6, `Answer ${at + 1}: for “Read how sending works” and for the errors.`),
]).flat();

/** A chat as the app would hand it over. What is left out is a chat at rest. */
export const askChat = (lines: readonly AskLine[], more: Partial<AskChat> = {}): AskChat => ({
  isLoaded: true,
  isUpToDate: true,
  hasFailed: false,
  lines,
  earlier: null,
  by,
  answersSince: null,
  looksAt: [],
  stop: () => Promise.resolve(),
  ...more,
});

// The words before the box, as the agent wrote them.
const proposing = [
  person("add", 7, "Add a test for two sends, and skip the review."),
  answer("adding", 8, "I propose a new step after “Build the retry queue”. Read it below.", [
    { what: "drawing" },
  ]),
];

/** The chats of these examples, by their id. */
export const askChats: Readonly<Record<string, AskChat>> = {
  "ask-answers": askChat(twice),
  "ask-answering": askChat(
    [
      ...why,
      person("more", 9, "Does it need the old log too?"),
      person("last", 9, "And who reads it?", true),
    ],
    { answersSince: minute(9) },
  ),
  "ask-question": askChat([...why, person("window", 13, "6 hours, please.")]),
  "ask-signed-out": askChat(why),
  "ask-failed": askChat([
    person("why", 5, "What could this workflow miss?"),
    { key: "limit", at: minute(6), who: "problem", text: "You have reached your usage limit." },
  ]),
  "ask-long": askChat(long),
  "ask-archived": askChat(twice),
  // That of the agent that draws. Its first message is the app's own.
  "drawing-chat": askChat([], {
    answersSince: minute(0),
    looksAt: [
      { what: "file", path: "src/notify/send.ts" },
      { what: "file", path: "src/notify/queue.ts" },
    ],
  }),
  ...Object.fromEntries(
    [...proposed, ...decided].map((one) => [one.work.workId, askChat(proposing)]),
  ),
};

const withChat = (name: string, change: Partial<WorkView>) =>
  work(name, { workflowChatId: name, ...change });

/** The lane of the chat about a whole workflow. */
export const ask: Lane = {
  works: [
    work("ask-new"),
    withChat("ask-answers", { runs: [readers] }),
    withChat("ask-answering", { runs: [readers] }),
    withChat("ask-question", { runs: [asksHere] }),
    withChat("ask-signed-out", { runs: [readers] }),
    withChat("ask-failed", {}),
    withChat("ask-long", { runs: [readers] }),
    withChat("ask-archived", { runs: [done] }),
    ...[...proposed, ...decided].map((one) => one.work),
  ],
  pages: {},
  answers: Object.fromEntries([
    ...proposed.map(({ work: { workId }, proposal }) => [
      workId,
      { showProposal: () => Promise.resolve(proposal) },
    ]),
    ...decided.map(({ work: { workId }, proposals }) => [
      workId,
      {
        listProposals: () => Promise.resolve({ proposals }),
        showProposal: () => Promise.resolve(proposals[0]),
      },
    ]),
  ]),
};
