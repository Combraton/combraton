// Which messages in the chat of a step begin a round because the work was sent back, and why. Only the
// events of our runs say so: a person can write the same words in the chat.
import { keysHidden } from "@combraton/drawing";
import type { ChatRound } from "@combraton/drawing/views";
import { keyOf, type NumberedRunEvent, type RunEvent } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { Chats } from "./chats.ts";
import { fromRunner } from "./errors.ts";
import type { RunRecord } from "./records.ts";
import { eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";

type SentBack = Extract<RunEvent, { type: "sentBack" }>;
type Reason = ChatRound["reasons"][number];
/** A round with the key of its agent's work, by which the app names the message. */
type KeyedRound = Omit<ChatRound, "messageId"> & { readonly key: string };

type Start = Extract<RunEvent, { type: "stepStarted" | "agentRestarted" }>;

const isStart = (event: RunEvent): event is Start =>
  event.type === "stepStarted" || event.type === "agentRestarted";

// All that sent the work back to this round of the step, one for each step that did. None when the round
// began for another reason.
function whatSentBack(before: readonly RunEvent[], stepId: string, round: number) {
  // The person let it begin anew, whatever was said of it before.
  const anew = before.findLastIndex(
    (event) => event.type === "continued" && event.redo && event.stepId === stepId,
  );
  const bySender = new Map<string, SentBack>();
  for (const event of before.slice(anew + 1))
    if (event.type === "sentBack" && event.to === stepId && event.round === round)
      bySender.set(event.from, event);
  return [...bySender.values()];
}

function reasonOf(
  run: RunRecord,
  before: readonly RunEvent[],
  { from, note, personSays }: SentBack,
): readonly Reason[] {
  const step = run.plan.workflow.steps.find(({ id }) => id === from);
  if (!step) return [];
  const { kind, name } = step;
  if (personSays !== undefined || kind === "question") return [{ by: "you", name, why: "" }];
  if (kind === "review") {
    return [{ by: "review", name, why: keysHidden(note.trim()).split("\n", 1)[0] ?? "" }];
  }
  const check = before.findLast((event) => event.type === "checkEnded" && event.stepId === from);
  return check?.type === "checkEnded" ? [{ by: "check", name, why: check.command }] : [];
}

/** Who sent the work back to this round of a step, from what happened `before` it, and why. */
export const whyRound = (
  run: RunRecord,
  before: readonly RunEvent[],
  { stepId, round }: Pick<Start, "stepId" | "round">,
): readonly Reason[] =>
  whatSentBack(before, stepId, round).flatMap((one) => reasonOf(run, before, one));

/** The rounds of these steps that began because the work was sent back. */
export function roundsIn(
  run: RunRecord,
  numbered: readonly NumberedRunEvent[],
  stepIds: ReadonlySet<string>,
): readonly KeyedRound[] {
  const events = numbered.map(({ event }) => event);
  return events.flatMap((event, index) => {
    if (!isStart(event) || !stepIds.has(event.stepId)) return [];
    const { stepId, round } = event;
    const reasons = whyRound(run, events.slice(0, index), event);
    const key = keyOf(run.runId, stepId, round, event.type === "agentRestarted");
    return reasons.length === 0 ? [] : [{ key, round, reasons }];
  });
}

/**
 * The rounds in the chat of a step, by the message with which each begins. The chat of a second path
 * can be a copy, so the rounds of the first path are with them.
 */
export const chatRounds = Effect.fn("chatRounds")(function* ({ chatId }: { chatId: string }) {
  const runs = yield* (yield* Store).runsWithChat(chatId);
  const all = yield* Effect.forEach(runs, (run) =>
    Effect.map(eventsOf(run), (events) => ({ run, events })),
  );
  const stepIds = new Set(
    all.flatMap(({ events }) =>
      events.flatMap(({ event }) =>
        isStart(event) && event.chatId === chatId ? [event.stepId] : [],
      ),
    ),
  );
  const chats = yield* Chats;
  const rounds = yield* Effect.forEach(
    all.flatMap(({ run, events }) => roundsIn(run, events, stepIds)),
    ({ key, ...round }) =>
      Effect.map(chats.messageOf(key), (messageId): ChatRound => ({ messageId, ...round })),
  ).pipe(Effect.catch(fromRunner));
  return { rounds };
});
