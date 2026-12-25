// A question of an agent in words: which answers the person can pick outside of its chat, and how one
// of them goes back.
import { type AgentRequest, RunnerError, type StepHandle } from "@combraton/runner";
import {
  CommandId,
  type OrchestrationV2TurnItem,
  type OrchestrationV2UserInputQuestion,
  ThreadId,
} from "@combraton-base/contracts";
import * as Effect from "effect/Effect";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { cannot } from "./stepChats.ts";

type Asked = Extract<AgentRequest, { readonly kind: "question" }>;

const questionsOf = (items: readonly OrchestrationV2TurnItem[], requestId: string) =>
  items.flatMap((item) =>
    item.type === "user_input_request" && item.requestId === requestId ? item.questions : [],
  );

/**
 * Whether one of its answers is all that the agent asks for. A picture beside an answer, an answer
 * that is filled in already and two answers with the same words are shown only in the chat.
 */
const isPlainChoice = (question: OrchestrationV2UserInputQuestion) => {
  const { options, multiSelect, initialAnswer } = question;
  const labels = new Set(options.map(({ label }) => label));
  return (
    options.length > 0 &&
    labels.size === options.length &&
    multiSelect !== true &&
    initialAnswer === undefined &&
    options.every(({ preview }) => preview === undefined)
  );
};

/** What an agent asks in words, from its request and the cards of its chat. */
export function questionIn(requestId: string, items: readonly OrchestrationV2TurnItem[]): Asked {
  const [question, ...others] = questionsOf(items, requestId);
  const title = question?.question ?? "The agent asks something.";
  const asked = { kind: "question", requestId, title } as const;
  if (question === undefined || others.length > 0 || !isPlainChoice(question)) return asked;
  const answers = question.options.map(({ label, description }) =>
    // An agent that says nothing about an answer has its words here a second time.
    description === label ? { say: label } : { say: label, about: description },
  );
  return { ...asked, answers, canSay: question.allowCustomAnswer !== false };
}

// What the agent wants to get for these words, or `undefined` when it does not take them.
function valueFor(items: readonly OrchestrationV2TurnItem[], requestId: string, answer: string) {
  const { answers, canSay } = questionIn(requestId, items);
  const [question] = questionsOf(items, requestId);
  if (question === undefined || answers === undefined) return undefined;
  const option = question.options.find(({ label }) => label === answer);
  if (option === undefined && canSay !== true) return undefined;
  return { [question.id]: option?.value ?? option?.label ?? answer };
}

const notHere = new RunnerError({
  why: "notFound",
  message: "The agent does not take this answer.",
});
const tooLate = new RunnerError({ why: "notNow", message: "This was answered already." });

/**
 * Answers a question as if the person had answered it in the chat, so that the chat shows it and the
 * later agents are told of it in the same way. The first answer counts, wherever it is given.
 */
export const answerQuestion = Effect.fn("stepRunner.answerQuestion")(function* (
  to: { readonly step: StepHandle; readonly requestId: string; readonly answer: string },
  answered: Set<string>,
) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const threadId = ThreadId.make(to.step.chatId);
  const { runtimeRequests, turnItems } = yield* threads
    .getThreadRecords(threadId, ["runtimeRequests", "turnItems"], {
      turnItemTypes: ["user_input_request"],
    })
    .pipe(Effect.mapError(cannot("What the agent asks could not be read.")));
  const request = runtimeRequests.find(({ id }) => id === to.requestId);
  if (request?.kind !== "user_input") return yield* notHere;
  if (request.status !== "pending" || answered.has(request.id)) return yield* tooLate;
  const answers = valueFor(turnItems, request.id, to.answer);
  if (answers === undefined) return yield* notHere;
  answered.add(request.id);
  yield* threads
    .dispatch({
      type: "runtime-request.respond",
      commandId: CommandId.make(`drawing-answer:${request.id}`),
      threadId,
      requestId: request.id,
      answers,
      // Without these, nobody could tell later that the person said it.
      createdBy: "user",
      creationSource: "web",
    })
    .pipe(
      // Also when it takes so long that nobody waits for it any more.
      Effect.onError(() => Effect.sync(() => answered.delete(request.id))),
      Effect.mapError(cannot("The answer did not reach the agent.")),
    );
});
