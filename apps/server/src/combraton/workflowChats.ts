// The chats about whole workflows, as normal chats of the app. What their agents may do is not decided
// here: workflowLock.ts, workflowTools.ts and the programs of the agents hold them to reading.
import { keysHidden } from "@combraton/drawing";
import { messageIdsOf } from "@combraton/drawing/workflow-chat";
import type { RunnerError } from "@combraton/runner";
import {
  type ChatEntry,
  type NewWorkflowChat,
  type QuestionInChat,
  type WhoAnswers,
  WorkflowChats,
} from "@combraton/server";
import { turnItemIsWorkspacePreparation } from "@combraton-base/client-runtime/state/turn-item-presentation";
import {
  CommandId,
  MessageId,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2TurnItem,
  ProjectId,
  ThreadId,
} from "@combraton-base/contracts";
import { withoutRoutineSpans } from "@combraton-base/shared/observability";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";

import * as ThreadLaunch from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import type * as ProjectService from "../project/ProjectService.ts";
import type * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import type * as ServerSettings from "../serverSettings.ts";
import { doingWords } from "./doingWords.ts";
import { modelFor } from "./stepAgents.ts";
import { cannot, chatOf } from "./stepChats.ts";
import { isByPerson, isTakenBack } from "./stepWords.ts";
import { isWorkflowChat, workflowChatId } from "./workflowChatIds.ts";

// What stands there is the person's question, although our server sends it.
const byThePerson = { createdBy: "user", creationSource: "web" } as const;
const LONGEST_OUTPUT = 500;

const selectionFor = (projectId: ProjectId, { agent, model, effort }: WhoAnswers) =>
  modelFor({ agent, model: model ?? undefined, effort, projectId });

const begin = Effect.fn("workflowChats.begin")(function* (chat: NewWorkflowChat) {
  const projectId = ProjectId.make(chat.projectId);
  const modelSelection = yield* selectionFor(projectId, chat);
  yield* (yield* ThreadLaunch.ThreadLaunchService)
    .launch({
      ...byThePerson,
      commandId: CommandId.make(chat.chatId),
      threadId: ThreadId.make(chat.chatId),
      projectId,
      title: chat.title,
      titleRenamed: true,
      modelSelection,
      runtimeMode: "approval-required",
      interactionMode: "default",
      workspaceStrategy: { type: "existing_worktree", worktreePath: chat.folder },
      initialMessage: {
        messageId: MessageId.make(messageIdsOf(chat.chatId, chat.questionId).first),
        text: chat.text,
        attachments: [],
      },
    })
    .pipe(Effect.mapError(cannot("The agent could not be asked.")));
});

const write = Effect.fn("workflowChats.write")(function* (
  message: Parameters<WorkflowChats["Service"]["write"]>[0],
) {
  const { chatId, questionId, by } = message;
  const { projectId } = yield* chatOf(chatId);
  const modelSelection = by === null ? undefined : yield* selectionFor(projectId, by);
  // Not made from the question: the app refuses a command for good that it refused once.
  const command = `workflow-question:${yield* (yield* SecureRandom.SecureRandom).uuidV4()}`;
  yield* (yield* ThreadManagement.ThreadManagementService)
    .sendToThread({
      ...byThePerson,
      projectId,
      commandId: CommandId.make(command),
      messageId: MessageId.make(messageIdsOf(chatId, questionId).later),
      threadId: ThreadId.make(chatId),
      text: message.text,
      attachments: [],
      ...(modelSelection === undefined ? {} : { modelSelection }),
      mode: "queue",
    })
    .pipe(Effect.mapError(cannot("The agent could not be asked.")));
});

const has = Effect.fn("workflowChats.has")(function* ({ chatId, questionId }: QuestionInChat) {
  const { first, later } = messageIdsOf(chatId, questionId);
  const { messages } = yield* (yield* ThreadManagement.ThreadManagementService)
    .getThreadRecords(ThreadId.make(chatId), ["messages"], {
      messageIds: [first, later].map((id) => MessageId.make(id)),
    })
    .pipe(Effect.mapError(cannot("What was said in this chat could not be read.")));
  return messages.length > 0;
});

interface Said extends Pick<ChatEntry, "who" | "text"> {
  readonly at: DateTime.Utc;
}

/** What an agent did, in one line. Of a command that failed, the end of what it printed too. */
const actionWords = (item: OrchestrationV2TurnItem): string | null => {
  const words = doingWords(item);
  if (words === null || item.type !== "command_execution" || !item.exitCode) return words;
  // Keys go before the cut: behind it could stand a password without the word that names it.
  const printed = keysHidden((item.output ?? "").trim()).slice(-LONGEST_OUTPUT);
  return `${words}\nIt failed with ${item.exitCode}.${printed === "" ? "" : ` It printed at the end:\n${printed}`}`;
};

const entriesOf = Effect.fn("workflowChats.entriesOf")(function* (chatId: string) {
  yield* chatOf(chatId);
  const { messages, runs, turnItems } = yield* (yield* ThreadManagement.ThreadManagementService)
    .getThreadRecords(ThreadId.make(chatId), ["messages", "runs", "turnItems"])
    .pipe(Effect.mapError(cannot("What was said in this chat could not be read.")));
  const said = messages
    .filter((message) => message.text.trim() !== "" && !isTakenBack(message, runs))
    .map((message): Said => {
      const who = message.role === "assistant" ? "agent" : isByPerson(message) ? "person" : "app";
      return { at: message.createdAt, who, text: message.text };
    });
  // Not every program of an agent writes its words down as a message too.
  const known = new Set(messages.map(({ id }) => id));
  const done = turnItems.flatMap((item): readonly Said[] => {
    const at = item.startedAt ?? item.updatedAt;
    if (item.type === "assistant_message") {
      const isNew = item.text.trim() !== "" && !known.has(item.messageId);
      return isNew ? [{ at, who: "agent", text: item.text }] : [];
    }
    // The app gets the folder ready itself, and writes that down as a command.
    const text = turnItemIsWorkspacePreparation(item) ? null : actionWords(item);
    return text === null ? [] : [{ at, who: "action", text }];
  });
  return [...said, ...done]
    .toSorted((a, b) => DateTime.toEpochMillis(a.at) - DateTime.toEpochMillis(b.at))
    .map(({ at, who, text }): ChatEntry => ({ at: DateTime.formatIso(at), who, text }));
});

/** Refuses what the agent in such a chat asks for. A question in words stays for the person. */
const refuse = Effect.fnUntraced(function* (event: OrchestrationV2DomainEvent) {
  if (event.type !== "runtime-request.updated" || !isWorkflowChat(event.threadId)) return;
  const { id: requestId, kind, status } = event.payload;
  if (status !== "pending" || kind === "user_input") return;
  yield* (yield* ThreadManagement.ThreadManagementService)
    .dispatch({
      type: "runtime-request.respond",
      commandId: CommandId.make(`workflow-refusal:${requestId}`),
      threadId: event.threadId,
      requestId,
      decision: "decline",
    })
    .pipe(
      // It is open still, or the turn is over. Either way nothing is allowed.
      Effect.catch((error) => Effect.logWarning("A request could not be refused", error)),
    );
});

/**
 * Their programs are set to ask for nothing. This is for one that asks all the same, and it looks at all
 * chats at once, so that it is there after a restart and for each way in which a message comes.
 */
const refuseAll = Effect.gen(function* () {
  const threads = yield* ThreadManagement.ThreadManagementService;
  yield* threads.streamDomainEvents.pipe(
    Stream.runForEach(refuse),
    Effect.tapError((error) => Effect.logWarning("The chats could not be watched", error)),
    // oxlint-disable-next-line combraton/no-unbounded-retry -- a guard must never stop by itself; it ends with the app
    Effect.retry(Schedule.spaced("1 second")),
  );
});

type Needs =
  | ProjectService.ProjectService
  | ProviderRegistry.ProviderRegistry
  | SecureRandom.SecureRandom
  | ServerSettings.ServerSettingsService
  | ThreadLaunch.ThreadLaunchService
  | ThreadManagement.ThreadManagementService;

/** Makes the chats about whole workflows in the app, and refuses all that their agents ask for. */
export const layerWorkflowChats = Layer.effect(
  WorkflowChats,
  Effect.gen(function* () {
    const context = yield* Effect.context<Needs>();
    yield* refuseAll.pipe(withoutRoutineSpans, Effect.forkScoped);
    const here = <A>(effect: Effect.Effect<A, RunnerError, Needs>) =>
      Effect.provideContext(effect, context);
    return WorkflowChats.of({
      idOf: workflowChatId,
      begin: flow(begin, here),
      write: flow(write, here),
      has: flow(has, here),
      entriesOf: flow(entriesOf, here),
    });
  }),
);
