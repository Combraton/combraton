// Which messages in the chat of a step begin a round because the work was sent back, and why. Only the
// events of our runs say so: a person can write the same words in the chat.
import type { ChatRound } from "@combraton/drawing/views";
import { keyOf, type NumberedRunEvent, type RunEvent } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { Chats } from "./chats.ts";
import { fromRunner } from "./errors.ts";
import type { RunRecord } from "./records.ts";
import { eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";

type SentBack = Extract<RunEvent, { type: "sentBack" }>;
/** A round with the key of its agent's work, by which the app names the message. */
type KeyedRound = Omit<ChatRound, "messageId"> & { readonly key: string };

type Start = Extract<RunEvent, { type: "stepStarted" | "agentRestarted" }>;

const isStart = (event: RunEvent): event is Start =>
  event.type === "stepStarted" || event.type === "agentRestarted";

// What sent the work back to this round of the step. `null` when it began for another reason.
function whatSentBack(before: readonly RunEvent[], stepId: string, round: number): SentBack | null {
  const last = before.findLast(
    (event) =>
      (event.type === "sentBack" && event.to === stepId) ||
      // The person let it begin anew, whatever was said of it before.
      (event.type === "continued" && event.redo && event.stepId === stepId),
  );
  return last?.type === "sentBack" && last.round === round ? last : null;
}

function reasonOf(
  run: RunRecord,
  before: readonly RunEvent[],
  { from, note, personSays }: SentBack,
): Pick<ChatRound, "by" | "why"> | null {
  const kind = run.plan.workflow.steps.find(({ id }) => id === from)?.kind;
  if (personSays !== undefined || kind === "question") return { by: "you", why: "" };
  if (kind === "review") return { by: "review", why: note.trim().split("\n", 1)[0] ?? "" };
  const check = before.findLast((event) => event.type === "checkEnded" && event.stepId === from);
  return check?.type === "checkEnded" ? { by: "check", why: check.command } : null;
}

/** Why this round of a step began, from what happened `before` it. `null` when nothing came back to it. */
export function whyRound(
  run: RunRecord,
  before: readonly RunEvent[],
  { stepId, round }: { readonly stepId: string; readonly round: number },
): Pick<ChatRound, "by" | "why"> | null {
  const back = whatSentBack(before, stepId, round);
  return back && reasonOf(run, before, back);
}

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
    const reason = whyRound(run, events.slice(0, index), event);
    const key = keyOf(run.runId, stepId, round, event.type === "agentRestarted");
    return reason === null ? [] : [{ key, round, ...reason }];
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
