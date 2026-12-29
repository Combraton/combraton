// A piece of work that began in a normal chat: the chat is a step of it, and it is done already.
import { doneFirst, isChatCard, type Workflow } from "@combraton/drawing";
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

/** The chat that a work began in, or `null` when there is none, or none that can be read. */
export const chatBefore = Effect.fn("chatBefore")(function* (chatId: string | null) {
  if (chatId === null) return null;
  return yield* (yield* Chats)
    .look(chatId)
    .pipe(
      Effect.catch((error) =>
        error.why === "notFound"
          ? Effect.succeed(null)
          : Effect.logWarning("The chat of a work could not be read", error).pipe(Effect.as(null)),
      ),
    );
});

const refuse = Effect.fnUntraced(function* (chatId: string, chat: ChatNow, press: string) {
  if (yield* (yield* Chats).isAtWork(chatId)) {
    return yield* notNow(
      "The chat that this work began in is still at work.",
      `Wait until it is done, or stop it there. Then ${press}.`,
    );
  }
  if (!chat.isInProject) {
    return yield* notNow(
      "The chat that this work began in has a folder of its own, so a run would not see its files.",
      `Bring its changes into the project first, then ${press}.`,
    );
  }
});

/**
 * The chat counts as done, and the steps after it get its last answer. An agent that is the same as
 * the one of the chat goes on in a copy, so that nothing is ever written into the chat itself. The
 * card that the app made for a chat never runs, also when there is nothing to take from the chat.
 */
export const fromChat = Effect.fn("fromChat")(function* (
  { startedFromChat: chatId, startedFromStep: stepId, origin }: WorkRecord,
  drawn: Workflow,
  /** What to do again after a refusal, such as "press Run". */
  press: string,
) {
  const nothing: FromChat = { workflow: drawn, reused: [], continueChats: [] };
  const workflow = stepId === null ? drawn : doneFirst(drawn, stepId);
  const card = workflow.steps.find(({ id }) => id === stepId);
  if (chatId === null || card?.kind !== "agent") return nothing;
  const isOurCard = isChatCard(card);
  if (!isOurCard && origin.kind !== "chat") return nothing;
  // Its card says why there is nothing. The agents after it are told nothing about it.
  const without = (opens: string | null): FromChat =>
    isOurCard
      ? {
          workflow,
          reused: [{ stepId: card.id, result: "", said: "", chatId: opens, inChat: true }],
          continueChats: [],
        }
      : nothing;
  const chat = yield* (yield* Chats).look(chatId).pipe(
    Effect.catchIf(
      ({ why }) => why === "notFound",
      () => Effect.succeed(null),
    ),
    Effect.catch(fromRunner),
  );
  if (chat === null) return without(null);
  yield* refuse(chatId, chat, press);
  if (chat.said === "") return without(chatId);
  const { agent } = chat;
  const { model: _model, effort: _effort, ...same } = card;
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
    reused: [{ stepId: card.id, result: lineOf(chat.said), said: chat.said, chatId, inChat: true }],
    continueChats: goesOn.map((step) => ({ stepId: step.id, from: chat.point })),
  };
  return taken;
});
