// Which step of a run is done in a chat. Only our own records say so, never the agent in the chat.
import type { CallError } from "@combraton/drawing/views";
import { DrawingRuns, notesLeftOut, type RunLog } from "@combraton/runner";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";

import type { Chats } from "./chats.ts";
import { type WhatCounts, whatCounts } from "./other-paths.ts";
import type { RunRecord } from "./records.ts";
import { eventsOf } from "./run-past.ts";
import { layerStore, Store } from "./store.ts";

/** The latest round of the step that is done in a chat. */
export interface ChatStep {
  readonly workId: string;
  readonly runId: string;
  readonly stepId: string;
  readonly round: number;
  /** Its agent will still hand something back. Later the person can go on talking in the chat. */
  readonly isAtWork: boolean;
}

/** What the memory tools have to know about the chat they are called from. */
export interface ChatPlace extends WhatCounts {
  /** `null` for a normal chat, and for the chat of an agent that draws. */
  readonly step: ChatStep | null;
}

/** Tells the memory tools of an agent where they are called from. */
export class ChatSteps extends Context.Service<
  ChatSteps,
  {
    readonly placeOf: (chat: {
      readonly projectId: string;
      readonly chatId: string;
    }) => Effect.Effect<ChatPlace, CallError>;
  }
>()("@combraton/server/chat-steps/ChatSteps") {}

const stepIn = Effect.fnUntraced(function* (run: RunRecord, chatId: string) {
  const [last] = (yield* eventsOf(run)).toReversed().flatMap(({ event }) => {
    const isStart = event.type === "stepStarted" || event.type === "agentRestarted";
    return isStart && event.chatId === chatId ? [event] : [];
  });
  if (last === undefined) return null;
  const { workId, runId, view } = run;
  const { stepId, round } = last;
  const now = view?.steps.find((step) => step.stepId === stepId && step.chatId === chatId);
  const isAtWork = now?.state === "working" || now?.state === "needsYou";
  const step: ChatStep = { workId, runId, stepId, round, isAtWork };
  return step;
});

const placeOf = Effect.fn("ChatSteps.placeOf")(function* (chat: {
  readonly projectId: string;
  readonly chatId: string;
}) {
  for (const run of yield* (yield* Store).runsWithChat(chat.chatId)) {
    const step = yield* stepIn(run, chat.chatId);
    if (step === null) continue;
    const without = notesLeftOut(run.plan, step.stepId);
    return {
      step,
      ...(yield* whatCounts(chat.projectId, run)),
      ...(without.length > 0 && { without }),
    };
  }
  return { step: null, ...(yield* whatCounts(chat.projectId, null)) };
});

/** Reads it from the runs of this app. */
export const layerChatSteps = Layer.effect(
  ChatSteps,
  Effect.gen(function* () {
    const here = Effect.provideContext(
      yield* Effect.context<Chats | DrawingRuns | RunLog | Store>(),
    );
    return ChatSteps.of({ placeOf: flow(placeOf, here) });
  }),
).pipe(Layer.provide(layerStore));
