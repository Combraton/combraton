import { MessageId, ThreadId, TurnItemId } from "@combraton-base/contracts";
import type { OrchestrationV2ProjectedTurnItem } from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";

import { roundsOf } from "./chatRounds";

const at = DateTime.makeUnsafe("2026-12-24T10:00:00.000Z");
const threadId = ThreadId.make("chat");

const told = (id: string, text: string): OrchestrationV2ProjectedTurnItem => ({
  position: 0,
  visibility: "local",
  sourceThreadId: threadId,
  sourceItemId: TurnItemId.make(id),
  item: {
    id: TurnItemId.make(id),
    threadId,
    runId: null,
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: 0,
    status: "completed",
    title: null,
    startedAt: at,
    completedAt: at,
    updatedAt: at,
    type: "user_message",
    createdBy: "system",
    creationSource: "server",
    messageId: MessageId.make(id),
    inputIntent: "turn_start",
    text,
    attachments: [],
  },
});

// As the runner writes it. `combraton/runner/test/round-words.test.ts` holds the same sentences.
const brief = (...parts: readonly string[]) =>
  ["You do one step of a larger piece of work. Do only yours.", ...parts].join("\n\n");
const cameBack = "Your work was sent back. The files are as you left them.";
const review =
  "Put right what the text between the marks finds wrong. That is part of your step now:";
const check = "A command that has to prove this work fails on it. The command:";

const chat = [
  told("first", brief("# Your step: Build")),
  told("person", "How is it going?"),
  told(
    "second",
    brief(cameBack, review, "<k3x9>\nThe expiry message still sends.\nMore.\n</k3x9>"),
  ),
  told("third", brief(cameBack, check, "npm test -- notify", "It printed:\n<k3x9>\nno\n</k3x9>")),
  told("fourth", brief(cameBack, "# What the person said later")),
];

describe("the rounds of a chat", () => {
  it("begin where the work was sent back, and say by whom and why", () => {
    expect([...roundsOf(chat, true)]).toEqual([
      ["second", { round: 2, by: "review", why: "The expiry message still sends." }],
      ["third", { round: 3, by: "check", why: "npm test -- notify" }],
      ["fourth", { round: 4, by: "you", why: "" }],
    ]);
  });

  it("have no number while earlier lines are not loaded, or in a chat that began later", () => {
    expect([...roundsOf(chat, false).values()].map(({ round }) => round)).toEqual([
      null,
      null,
      null,
    ]);
    expect(roundsOf(chat.slice(2), true).get("second")?.round).toBe(null);
  });
});
