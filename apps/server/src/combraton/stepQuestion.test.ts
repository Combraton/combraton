// Which questions of an agent have answers to pick from, and what comes back when one is picked.
import { type AgentRequest, StepRunner } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import {
  CommandId,
  type OrchestrationV2UserInputQuestion,
  RuntimeRequestId,
  ThreadId,
} from "@combraton-base/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { step, withTurns } from "./stepRunnerTestkit.ts";

// As Claude Code sends it: the question is its own id, and an empty explanation is the label again.
const plain: OrchestrationV2UserInputQuestion = {
  id: "How long should it keep trying?",
  header: "Time",
  question: "How long should it keep trying?",
  options: [
    { label: "6 hours (Recommended)", description: "Most shops are back by then" },
    { label: "1 hour", description: "1 hour" },
  ],
  multiSelect: false,
};
const [six, one] = [plain.options[0]!, plain.options[1]!];
const answers = [
  { say: "6 hours (Recommended)", about: "Most shops are back by then" },
  { say: "1 hour" },
];

/** Lets an agent ask, and gives the request and what the runner sends next. */
const asked = Effect.fnUntraced(function* <E>(
  questions: readonly OrchestrationV2UserInputQuestion[],
  act: (
    request: AgentRequest,
    chatId: ThreadId,
  ) => Effect.Effect<void, E, StepRunner | ThreadManagement.ThreadManagementService>,
) {
  yield* withTurns(
    () => [({ ask }) => ask(questions, "live").pipe(Effect.andThen(Effect.never))],
    Effect.fnUntraced(function* (folder) {
      const runner = yield* StepRunner;
      const handle = yield* runner.startStep(step(folder));
      const [request] = yield* runner.requests(handle).pipe(Stream.take(1), Stream.runCollect);
      if (request === undefined) throw new Error("The agent asks.");
      yield* act(request, ThreadId.make(handle.chatId));
      yield* runner.stopStep(handle);
    }),
  );
});

it.live.each<[string, readonly OrchestrationV2UserInputQuestion[], object]>([
  ["one question with answers", [plain], { answers, canSay: true }],
  [
    "one that takes only its own answers",
    [{ ...plain, allowCustomAnswer: false }],
    { answers, canSay: false },
  ],
  ["two questions", [plain, { ...plain, id: "two" }], {}],
  ["several answers at once", [{ ...plain, multiSelect: true }], {}],
  ["no answers", [{ ...plain, options: [] }], {}],
  ["the same words twice", [{ ...plain, options: [one, { ...six, label: one.label }] }], {}],
  ["words that look the same", [{ ...plain, options: [six, { ...one, label: "6 Hours." }] }], {}],
  ["a picture of an answer", [{ ...plain, options: [six, { ...one, preview: "+--+" }] }], {}],
  ["an answer that is filled in", [{ ...plain, initialAnswer: "1 hour" }], {}],
])("tells the answers only of what can be picked: %s", ([, questions, more]) =>
  asked(questions, (request) =>
    Effect.sync(() => {
      const about = { kind: "question", requestId: expect.any(String), title: plain.question };
      expect(request).toEqual({ ...about, ...more });
    }),
  ),
);

it.live("counts the answer in the chat when that came first, and tells the run its words", () =>
  asked(
    [{ ...plain, options: [six, { ...one, value: "1h" }] }],
    Effect.fnUntraced(function* ({ requestId }, chatId) {
      const runner = yield* StepRunner;
      const threads = yield* ThreadManagement.ThreadManagementService;
      const handle = { key: "run-1/build/1", chatId };
      // The question once more, then what became of it.
      const isSeen = yield* Deferred.make<void>();
      const seen = yield* runner.requests(handle).pipe(
        Stream.tap(() => Deferred.succeed(isSeen, undefined)),
        Stream.take(2),
        Stream.runCollect,
        Effect.forkChild({ startImmediately: true }),
      );
      yield* Deferred.await(isSeen);
      yield* threads.dispatch({
        type: "runtime-request.respond",
        commandId: CommandId.make("in-the-chat"),
        threadId: chatId,
        requestId: RuntimeRequestId.make(requestId),
        answers: { [plain.id]: "1h" },
        createdBy: "user",
        creationSource: "web",
      });
      expect(yield* Fiber.join(seen)).toMatchObject([
        { kind: "question" },
        { kind: "gone", requestId, answer: "1 hour" },
      ]);
      const late = runner.answerQuestion({ step: handle, requestId, answer: six.label });
      expect(yield* Effect.flip(late)).toMatchObject({
        why: "notNow",
        message: "This was answered already.",
      });
    }),
  ),
);
