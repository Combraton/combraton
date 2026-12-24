// A piece of work that began in a normal chat: the chat is its first step, and it is done already.
import type { Workflow } from "@combraton/drawing";
import * as Effect from "effect/Effect";

import { type ChatNow, Chats } from "./chats.ts";
import { fromRunner, notNow } from "./errors.ts";
import type { RunPlan, WorkRecord } from "./records.ts";

/** What a run gets from the chat it began in. */
export type FromChat = Pick<RunPlan, "workflow" | "reused" | "continueChats">;

const LONGEST_LINE = 120;

/** The first line of the chat's last answer, for its card. */
const lineOf = (said: string) => {
  const line = said.split("\n", 1)[0]?.trim() ?? "";
  return line.length <= LONGEST_LINE ? line : `${line.slice(0, LONGEST_LINE - 1).trimEnd()}…`;
};

const refuse = Effect.fnUntraced(function* (chatId: string, chat: ChatNow) {
  if (yield* (yield* Chats).isAtWork(chatId)) {
    return yield* notNow(
      "The chat that this work began in is still at work.",
      "Wait until it is done, or stop it there. Then press Run.",
    );
  }
  if (!chat.isInProject) {
    return yield* notNow(
      "The chat that this work began in has a folder of its own, so a run would not see its files.",
      "Bring its changes into the project first, then press Run.",
    );
  }
});

/**
 * The chat counts as done, and the steps after it get its last answer. An agent that is the same as
 * the one of the chat goes on in a copy, so that nothing is ever written into the chat itself.
 */
export const fromChat = Effect.fn("fromChat")(function* (
  { startedFromChat: chatId, startedFromStep: stepId }: WorkRecord,
  workflow: Workflow,
) {
  const nothing: FromChat = { workflow, reused: [], continueChats: [] };
  const card = workflow.steps.find(({ id }) => id === stepId);
  if (chatId === null || card?.kind !== "agent") return nothing;
  const chat = yield* (yield* Chats).look(chatId).pipe(
    // Without the chat, its step is done like any other.
    Effect.catchIf(
      ({ why }) => why === "notFound",
      () => Effect.succeed(null),
    ),
    Effect.catch(fromRunner),
  );
  if (chat === null) return nothing;
  yield* refuse(chatId, chat);
  if (chat.said === "") return nothing;
  const { agent } = chat;
  const { model: _drawn, ...same } = card;
  const steps = workflow.steps.map((step) =>
    step === card && agent !== null && agent !== card.agent ? { ...same, agent } : step,
  );
  const goesOn = steps.filter(
    (step) =>
      step.kind === "agent" &&
      step.agent === agent &&
      (step.id === card.id || step.after.includes(card.id)),
  );
  const taken: FromChat = {
    workflow: { ...workflow, steps },
    reused: [{ stepId: card.id, result: lineOf(chat.said), said: chat.said, chatId }],
    continueChats: goesOn.map((step) => ({ stepId: step.id, from: chat.point })),
  };
  return taken;
});
