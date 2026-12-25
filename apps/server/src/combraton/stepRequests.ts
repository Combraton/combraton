// What an agent asks while it works, read from its chat.
import { type AgentRequest, RunnerError, type StepHandle } from "@combraton/runner";
import {
  type OrchestrationV2RuntimeRequest,
  type OrchestrationV2TurnItem,
  ThreadId,
} from "@combraton-base/contracts";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { plainReason } from "./claudeCommands.ts";
import { type Answers, giveAnswer, isOurs, tooLate } from "./stepAnswers.ts";
import { cannot } from "./stepChats.ts";
import { questionIn } from "./stepQuestion.ts";
import { answerInChat } from "./stepWords.ts";
import { mayAlsoOf, promptOf, wholeCommandOf } from "./wholeCommands.ts";

const titles: Partial<Record<OrchestrationV2RuntimeRequest["kind"], string>> = {
  command: "May I run this command?",
  "file-read": "May I read this file?",
  "file-change": "May I change this file?",
  "mcp-elicitation": "May I use this tool?",
  permission: "May I do this?",
};

const unread = Effect.mapError(cannot("What the agent asks could not be read."));

const requestOf = (
  { id, kind }: OrchestrationV2RuntimeRequest,
  items: readonly OrchestrationV2TurnItem[],
): AgentRequest | null => {
  if (kind === "user_input") return questionIn(id, items);
  const title = titles[kind];
  if (title === undefined) return null;
  const item = items.find((item) => item.type === "approval_request" && item.requestId === id);
  const { prompt = "", reason = "" } = item?.type === "approval_request" ? item : {};
  // The reason is only what the agent says. It must never stand where the command stands.
  // It stands in quote marks, and one of its own would end them early.
  const why = reason.replaceAll(/\s+/g, " ").replaceAll(/["“”]/g, "'").trim();
  const wholeCommand = kind === "command" ? wholeCommandOf(id, prompt) : undefined;
  const mayAlso = kind === "command" ? mayAlsoOf(id) : [];
  return {
    kind: "permission",
    requestId: id,
    title: why === "" || why === plainReason ? title : `${title} It says why: “${why}”`,
    detail: promptOf(id, prompt),
    ...(wholeCommand === undefined ? {} : { wholeCommand }),
    ...(mayAlso.length === 0 ? {} : { mayAlso }),
  };
};

const isAbout = (item: OrchestrationV2TurnItem, requestId: string) =>
  (item.type === "approval_request" || item.type === "user_input_request") &&
  item.requestId === requestId;

// Claude sends the words of a request a moment after the request itself. Together 2 seconds.
const WORDS = Schedule.max([Schedule.spaced("100 millis"), Schedule.recurs(20)]);

const openRequests = Effect.fnUntraced(function* (chatId: string) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const look = threads
    .getThreadRecords(ThreadId.make(chatId), ["runtimeRequests", "turnItems"], {
      runtimeRequestStatuses: ["pending"],
      turnItemTypes: ["approval_request", "user_input_request"],
    })
    .pipe(
      Effect.map(({ runtimeRequests, turnItems }) => ({
        open: runtimeRequests.filter(({ status }) => status === "pending"),
        turnItems,
      })),
      unread,
    );
  const { open, turnItems } = yield* look.pipe(
    Effect.repeat({
      until: ({ open, turnItems }) =>
        open.every(({ id }) => turnItems.some((item) => isAbout(item, id))),
      schedule: WORDS,
    }),
    // The schedule gives its own count when the words never came, so look once more.
    Effect.andThen(look),
  );
  return open.map((request) => requestOf(request, turnItems)).filter((request) => request !== null);
});

/**
 * The open requests of a chat, then each new one, and "gone" for one that nobody answered through
 * the runner.
 */
export const requestsOf = (chatId: string, answered: Answers) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const threads = yield* ThreadManagement.ThreadManagementService;
      const threadId = ThreadId.make(chatId);
      const afterSequence = yield* threads.getThreadEventSequence(threadId).pipe(unread);
      const news = threads
        .streamStoredEventsFrom({ threadId, afterSequence, eventType: "runtime-request.updated" })
        .pipe(Stream.mapError(cannot("What the agent asks could not be read.")));
      let shown: readonly AgentRequest[] = [];
      const look = Effect.fnUntraced(function* () {
        const open = yield* openRequests(chatId);
        const isIn = (all: readonly AgentRequest[], id: string) =>
          all.some(({ requestId }) => requestId === id);
        const over = shown.filter(({ requestId }) => !isIn(open, requestId));
        // The chat can be faster than an answer of the drawing that is on its way.
        const gone = yield* Effect.filter(over, ({ requestId }) =>
          Effect.map(isOurs(answered, requestId), (ours) => !ours),
        );
        const fresh = open.filter(({ requestId }) => !isIn(shown, requestId));
        shown = open;
        const closed = yield* Effect.forEach(gone, ({ kind, requestId }) =>
          kind === "question"
            ? Effect.map(answerInChat(chatId, requestId), (answer) => ({
                kind: "gone" as const,
                requestId,
                ...(answer === "" ? {} : { answer }),
              }))
            : Effect.succeed({ kind: "gone" as const, requestId }),
        );
        return [...closed, ...fresh];
      });
      return Stream.concat(Stream.make(null), news).pipe(
        Stream.mapEffect(look),
        Stream.flattenIterable,
      );
    }),
  );

/**
 * Gives the person's answer to the agent that waits for it. It ends when the app has taken the answer.
 * Whether the agent's program got it a moment later is not told to us: then only the chat says "Answer
 * delivery not confirmed", and the record of the run keeps a yes that may never have arrived.
 */
export const answerRequest = Effect.fn("stepRunner.answerRequest")(function* (
  to: { readonly step: StepHandle; readonly requestId: string; readonly allowed: boolean },
  answered: Answers,
) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const threadId = ThreadId.make(to.step.chatId);
  const { runtimeRequests } = yield* threads
    .getThreadRecords(threadId, ["runtimeRequests"])
    .pipe(unread);
  const request = runtimeRequests.find(({ id }) => id === to.requestId);
  if (request === undefined || titles[request.kind] === undefined) {
    return yield* new RunnerError({ why: "notFound", message: "The agent does not ask this." });
  }
  if (request.status !== "pending" || answered.has(to.requestId)) {
    return yield* tooLate;
  }
  const decision = to.allowed ? "accept" : "decline";
  yield* giveAnswer(answered, { threadId, requestId: request.id }, { decision });
});
