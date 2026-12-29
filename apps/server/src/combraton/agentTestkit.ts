// An agent that a test makes up, behind the app's real chats, turns and saved files. It needs no login.
import {
  type OrchestrationV2ProviderFailure,
  type OrchestrationV2ProviderSession,
  type OrchestrationV2UserInputQuestion,
  type ProviderTurnId,
  RuntimeRequestId,
  type ThreadId,
} from "@combraton-base/contracts";
import * as ProviderAdapter from "@combraton-base/provider-core/server/ProviderAdapter";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as PubSub from "effect/PubSub";
import * as Stream from "effect/Stream";

import { CodexProviderCapabilities } from "../orchestration-v2/Adapters/CodexAdapterSupport.ts";
import {
  brokenOff,
  commandEvent,
  driver,
  ended,
  type Event,
  type Input,
  instanceId,
  questionCard,
  requestCard,
  requestEvents,
  ranOn,
  saidEvent,
  threadAtWork,
  threadOf,
  turnIdOf,
  turnStarted,
} from "./agentTestkitEvents.ts";
import { keepCommand } from "./wholeCommands.ts";

/** How a turn of the made up agent ends: with words, or broken off. */
export type MadeUpEnd =
  | { readonly said: string; readonly model?: string }
  | { readonly failure: Pick<OrchestrationV2ProviderFailure, "class" | "message"> };

/** One turn, as the made up agent sees it. */
export interface MadeUpTurn {
  readonly chatId: ThreadId;
  readonly folder: string;
  /** Everything it was told in this turn. */
  readonly text: string;
  /**
   * Asks for a permission and waits for the answer. Without `what`, the agent names no command. With
   * `sent`, it is Codex that sent this.
   */
  readonly mayI: (what: string, why?: string, sent?: unknown) => Effect.Effect<boolean>;
  /**
   * Asks the person something in words. It does not wait for the answer, but gives what waits for
   * the one that comes back "live".
   */
  readonly ask: (
    question: OrchestrationV2UserInputQuestion | readonly OrchestrationV2UserInputQuestion[],
    answered: "live" | "message",
  ) => Effect.Effect<Effect.Effect<unknown>>;
  /** Runs a command that ends at once, in this way when the test says how. */
  readonly runs: (
    command: string,
    end?: { readonly exitCode: number; readonly output: string },
  ) => Effect.Effect<void>;
}

/** What the made up agent does in each turn. */
export type MadeUpAgent = (turn: MadeUpTurn) => Effect.Effect<MadeUpEnd>;

type Send = (...events: readonly Event[]) => Effect.Effect<unknown>;

const runs = (input: Input, send: Send): MadeUpTurn["runs"] =>
  Effect.fnUntraced(function* (command, end) {
    const now = yield* DateTime.now;
    yield* send(
      commandEvent(input, command, now, null),
      commandEvent(input, command, now, now, end),
    );
  });

const unused = (detail: string) => () =>
  Effect.fail(new ProviderAdapter.ProviderAdapterProtocolError({ driver, detail }));

/** What the agent asks in words, and the answers that come back while it waits. */
const makeQuestions = (session: OrchestrationV2ProviderSession, send: Send) => {
  const waiting = new Map<RuntimeRequestId, Deferred.Deferred<unknown>>();
  return {
    ask: (input: Input): MadeUpTurn["ask"] =>
      Effect.fnUntraced(function* (asked, answered) {
        const questions = "id" in asked ? [asked] : asked;
        const requestId = RuntimeRequestId.make(`request:${input.attemptId}:${questions[0]?.id}`);
        const now = yield* DateTime.now;
        const answer = Deferred.makeUnsafe<unknown>();
        waiting.set(requestId, answer);
        yield* send(...requestEvents(input, session, requestId, now, answered));
        yield* send(questionCard(input, requestId, questions, now));
        return Deferred.await(answer);
      }),
    answer: (requestId: RuntimeRequestId, answers: unknown) => {
      const answer = waiting.get(requestId);
      return answer === undefined ? Effect.void : Effect.asVoid(Deferred.succeed(answer, answers));
    },
  };
};

interface Working {
  readonly input: Input;
  readonly fiber: Fiber.Fiber<void>;
}

/** Runs the turns of one session, each beside the caller, as a real provider does. */
const makeTurns = (agent: MadeUpAgent, session: OrchestrationV2ProviderSession, send: Send) => {
  const working = new Map<ProviderTurnId, Working>();
  const waiting = new Map<RuntimeRequestId, Deferred.Deferred<boolean>>();
  const questions = makeQuestions(session, send);
  const mayI = (input: Input) =>
    Effect.fnUntraced(function* (what: string, why?: string, sent?: unknown) {
      const requestId = RuntimeRequestId.make(`request:${input.attemptId}:${what}`);
      const now = yield* DateTime.now;
      const answer = Deferred.makeUnsafe<boolean>();
      waiting.set(requestId, answer);
      if (sent !== undefined) keepCommand(requestId, sent);
      // In the order of Claude: the words come a moment after the request.
      yield* send(...requestEvents(input, session, requestId, now));
      yield* Effect.sleep("300 millis");
      yield* send(requestCard(input, requestId, { what, why }, now));
      return yield* Deferred.await(answer);
    });
  const work = Effect.fnUntraced(function* (input: Input) {
    const { threadId: chatId, message, runtimePolicy } = input;
    const place = { chatId, folder: runtimePolicy.cwd ?? session.cwd, text: message.text };
    const ways = { mayI: mayI(input), ask: questions.ask(input), runs: runs(input, send) };
    const end = yield* agent({ ...place, ...ways });
    if ("failure" in end) return yield* send(brokenOff(input, end.failure));
    const now = yield* DateTime.now;
    if (end.model !== undefined) yield* send(ranOn(input, end.model, now));
    return yield* send(saidEvent(input, end.said, now), ended(input, "completed"));
  });
  return {
    start: Effect.fnUntraced(function* (input: Input) {
      yield* send(threadAtWork(input), turnStarted(input, yield* DateTime.now));
      const fiber = yield* Effect.forkDetach(Effect.asVoid(work(input)));
      working.set(turnIdOf(input), { input, fiber });
    }),
    interrupt: Effect.fnUntraced(function* (turnId: ProviderTurnId) {
      const turn = working.get(turnId);
      if (turn === undefined) return;
      yield* Fiber.interrupt(turn.fiber);
      yield* send(ended(turn.input, "interrupted"));
    }),
    answer: (requestId: RuntimeRequestId, allowed: boolean, answers: unknown) => {
      const answer = waiting.get(requestId);
      return answer === undefined
        ? questions.answer(requestId, answers)
        : Effect.asVoid(Deferred.succeed(answer, allowed));
    },
  };
};

/** The app's adapter for the made up agent. It takes the place of Codex. */
export const madeUpAdapter = (
  agent: MadeUpAgent,
  canCopy = true,
): ProviderAdapter.ProviderAdapter["Service"] => ({
  instanceId,
  driver,
  getCapabilities: () => Effect.succeed(CodexProviderCapabilities),
  planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" }),
  openSession: Effect.fnUntraced(function* ({ providerSessionId, runtimePolicy, modelSelection }) {
    const events = yield* PubSub.unbounded<Event>();
    const now = yield* DateTime.now;
    const providerSession: OrchestrationV2ProviderSession = {
      id: providerSessionId,
      driver,
      providerInstanceId: instanceId,
      status: "ready",
      cwd: runtimePolicy.cwd ?? "",
      model: modelSelection.model,
      capabilities: CodexProviderCapabilities,
      createdAt: now,
      updatedAt: now,
      lastError: null,
    };
    const turns = makeTurns(agent, providerSession, (...all) => PubSub.publishAll(events, all));
    return {
      instanceId,
      driver,
      providerSessionId,
      providerSession,
      events: Stream.fromPubSub(events),
      ensureThread: ({ threadId }) => Effect.succeed(threadOf(providerSessionId, threadId, now)),
      resumeThread: ({ providerThread }) => Effect.succeed(providerThread),
      forkThread: ({ targetThreadId }) =>
        canCopy
          ? Effect.succeed(threadOf(providerSessionId, targetThreadId, now))
          : unused("This chat cannot be copied.")(),
      startTurn: turns.start,
      steerTurn: () => Effect.void,
      interruptTurn: ({ providerTurnId }) => turns.interrupt(providerTurnId),
      respondToRuntimeRequest: ({ requestId, decision, answers }) =>
        turns.answer(requestId, decision === "accept", answers),
      readThreadSnapshot: unused("No test reads a snapshot."),
      rollbackThread: unused("No test goes back in a chat."),
    };
  }),
});
