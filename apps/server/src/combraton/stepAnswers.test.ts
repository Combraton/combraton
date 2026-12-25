// The chat and the drawing answer the same request of an agent at the same moment.
import { type AgentRequest, StepRunner } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import {
  CommandId,
  type OrchestrationV2Command,
  type OrchestrationV2UserInputQuestion,
  RuntimeRequestId,
  ThreadId,
} from "@combraton-base/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import type { MadeUpAgent } from "./agentTestkit.ts";
import { answerQuestion } from "./stepQuestion.ts";
import { answerRequest, requestsOf } from "./stepRequests.ts";
import { step, withTurns } from "./stepRunnerTestkit.ts";

const question: OrchestrationV2UserInputQuestion = {
  id: "How long?",
  header: "Time",
  question: "How long?",
  options: [
    { label: "6 hours", description: "6 hours" },
    { label: "1 hour", description: "1 hour" },
  ],
  multiSelect: false,
};

type Respond = Extract<OrchestrationV2Command, { readonly type: "runtime-request.respond" }>;
type InChat = Pick<Respond, "answers" | "decision">;

/** Says when the news that a request is over makes somebody look whose answer it was. */
class Watched extends Map<string, Deferred.Deferred<boolean>> {
  readonly looked = Deferred.makeUnsafe<void>();
  override get(requestId: string) {
    Deferred.doneUnsafe(this.looked, Effect.void);
    return super.get(requestId);
  }
}

/** The app, where an answer of the drawing arrives only once the chat's own is known to all. */
const chatFirst = Effect.fnUntraced(function* (
  chatId: string,
  requestId: string,
  inChat: InChat,
  answered: Watched,
) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const answerInChat = threads.dispatch({
    type: "runtime-request.respond",
    commandId: CommandId.make("in-the-chat"),
    threadId: ThreadId.make(chatId),
    requestId: RuntimeRequestId.make(requestId),
    ...inChat,
    createdBy: "user",
    creationSource: "web",
  });
  return ThreadManagement.ThreadManagementService.of({
    ...threads,
    dispatch: (command) =>
      answerInChat.pipe(
        Effect.andThen(Deferred.await(answered.looked)),
        Effect.andThen(threads.dispatch(command)),
      ),
  });
});

/** What the run hears of the request after it was asked, and why the drawing was refused. */
const race = (asks: MadeUpAgent, inChat: InChat, check: (heard: AgentRequest) => void) =>
  withTurns(
    () => [asks],
    Effect.fnUntraced(function* (folder) {
      const runner = yield* StepRunner;
      const handle = yield* runner.startStep(step(folder));
      const answered = new Watched();
      const heard = yield* Queue.unbounded<AgentRequest>();
      yield* requestsOf(handle.chatId, answered).pipe(
        Stream.runForEach((request) => Queue.offer(heard, request)),
        Effect.forkChild({ startImmediately: true }),
      );
      const { kind, requestId } = yield* Queue.take(heard);
      const to = { step: handle, requestId };
      const answer =
        kind === "question"
          ? answerQuestion({ ...to, answer: "6 hours" }, answered)
          : answerRequest({ ...to, allowed: true }, answered);
      const refused = yield* answer.pipe(
        Effect.provideServiceEffect(
          ThreadManagement.ThreadManagementService,
          chatFirst(handle.chatId, requestId, inChat, answered),
        ),
        Effect.flip,
      );
      expect(refused).toMatchObject({ why: "notNow", message: "This was answered already." });
      check(yield* Queue.take(heard));
      yield* runner.stopStep(handle);
    }),
  );

describe("an answer in the drawing that the chat overtakes", () => {
  it.live("leaves the question to the words of the chat, and says that it was too late", () =>
    race(
      ({ ask }) => Effect.andThen(ask(question, "live"), Effect.never),
      { answers: { [question.id]: "1 hour" } },
      (heard) => expect(heard).toMatchObject({ kind: "gone", answer: "1 hour" }),
    ),
  );

  it.live("leaves a permission to the chat in the same way", () =>
    race(
      ({ mayI }) => Effect.andThen(mayI("npm test"), Effect.never),
      { decision: "decline" },
      (heard) => expect(heard).toMatchObject({ kind: "gone" }),
    ),
  );
});
