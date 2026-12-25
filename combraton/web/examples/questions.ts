// The examples of what waits for an answer in words: a question of the drawing, and one of an agent.
import type { OfferedAnswer } from "@combraton/drawing/views";

import { runAt, step } from "./story.ts";

/** The plan is ready, and a question of the drawing waits for the person. */
export const asksQuestion = runAt(
  "Waiting for your answer: how long to try.",
  [
    step("window", "needsYou", {
      line: "How long should we keep trying to send a pickup message?",
    }),
  ],
  {
    state: "needsYou",
    requests: [
      {
        kind: "question",
        requestId: "request-1",
        stepId: "window",
        title: "How long should we keep trying to send a pickup message?",
        answers: [
          { say: "6 hours", then: "continue" },
          { say: "24 hours", then: "continue" },
          { say: "Stop here", then: "end" },
        ],
        canSendBack: true,
        canSay: true,
      },
    ],
  },
);

/** An agent asks something in words. The person answers it in the chat of that step. */
export const agentAsks = runAt(
  "Claude Code asks you something.",
  [step("plan", "needsYou", { line: "Asks about old messages" })],
  {
    state: "needsYou",
    requests: [
      {
        kind: "agentQuestion",
        requestId: "request-3",
        stepId: "plan",
        chatId: "chat-plan",
        title: "Should the 214 messages from December be sent again?",
      },
    ],
  },
);

const howLong = "How long should a failed message keep retrying?";

const offering = (requestId: string, answers: readonly OfferedAnswer[]) =>
  runAt("Claude Code asks you something.", [step("plan", "needsYou", { line: howLong })], {
    state: "needsYou",
    requests: [
      {
        kind: "agentQuestion",
        requestId,
        stepId: "plan",
        chatId: "chat-plan",
        title: howLong,
        answers,
        canSay: true,
      },
    ],
    answered: [
      {
        requestId: "request-0",
        stepId: "errors",
        title: "Codex wants to run a command.",
        detail: "grep -c timeout logs/december.log",
        answer: "Allowed once",
      },
    ],
  });

const offers = [{ say: "6 hours (Recommended)" }, { say: "24 hours" }, { say: "1 hour" }];

/** What the agent says about each of these answers. */
const explained = [
  "A pickup message is useless once the parcel has been collected or sent back.",
  "Covers a whole day without the provider, as on 14 December.",
  "Few late messages, but a long outage loses some.",
].map((about, index) => ({ say: "", ...offers[index], about }));

/** An agent asks one question with ready answers. The person answers it anywhere. */
export const agentOffers = offering("request-4", offers);

/** The same, and the agent says something about each answer. */
export const agentExplains = offering("request-5", explained);
