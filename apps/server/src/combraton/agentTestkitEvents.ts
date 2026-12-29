// The records by which a provider tells the app what happens in a turn.
import {
  MessageId,
  NodeId,
  type OrchestrationV2ProviderFailure,
  type OrchestrationV2ProviderSession,
  type OrchestrationV2ProviderThread,
  type OrchestrationV2UserInputQuestion,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderThreadId,
  ProviderTurnId,
  type RuntimeRequestId,
  type ThreadId,
  TurnItemId,
} from "@combraton-base/contracts";
import type * as ProviderAdapter from "@combraton-base/provider-core/server/ProviderAdapter";
import type * as DateTime from "effect/DateTime";

/** The made up agent takes the place of Codex. */
export const driver = ProviderDriverKind.make("codex");
/** The provider instance that it takes the place of. */
export const instanceId = ProviderInstanceId.make("codex");

/** What a provider tells the app. */
export type Event = ProviderAdapter.ProviderAdapterEvent;
/** What the app gives a provider for one turn. */
export type Input = ProviderAdapter.ProviderAdapterTurnInput;

/** The name of a turn, from what started it. */
export const turnIdOf = ({ attemptId }: Input) => ProviderTurnId.make(`turn:${attemptId}`);

const about = (input: Input) => ({
  threadId: input.threadId,
  runId: input.runId,
  providerThreadId: input.providerThread.id,
  providerTurnId: turnIdOf(input),
  nativeItemRef: null,
});

const turnAtWork = (input: Input, startedAt: DateTime.Utc, model?: string): Event => ({
  type: "provider_turn.updated",
  driver,
  providerTurn: {
    ...(model === undefined ? {} : { model }),
    id: turnIdOf(input),
    providerThreadId: input.providerThread.id,
    nodeId: input.rootNodeId,
    runAttemptId: input.attemptId,
    nativeTurnRef: { driver, nativeId: `native:${input.attemptId}`, strength: "strong" },
    ordinal: input.runOrdinal,
    status: "running",
    startedAt,
    completedAt: null,
  },
});

/** The turn began. */
export const turnStarted = (input: Input, startedAt: DateTime.Utc) => turnAtWork(input, startedAt);

/** The provider took another model than the one it was asked for. */
export const ranOn = (input: Input, model: string, startedAt: DateTime.Utc) =>
  turnAtWork(input, startedAt, model);

/** The chat is at work. The app goes on after a restart only with such a one. */
export const threadAtWork = ({ providerThread }: Input): Event => ({
  type: "provider_thread.updated",
  driver,
  providerThread: { ...providerThread, status: "active" },
});

/** What the agent said at the end. */
export const saidEvent = (input: Input, text: string, at: DateTime.Utc): Event => ({
  type: "turn_item.updated",
  driver,
  turnItem: {
    ...about(input),
    id: TurnItemId.make(`said:${input.attemptId}`),
    nodeId: input.rootNodeId,
    parentItemId: null,
    ordinal: input.runOrdinal * 100 + 9,
    status: "completed",
    title: null,
    startedAt: at,
    completedAt: at,
    updatedAt: at,
    type: "assistant_message",
    messageId: MessageId.make(`said:${input.attemptId}`),
    text,
    streaming: false,
  },
});

/** A command of the agent, which goes on or has ended. */
export const commandEvent = (
  input: Input,
  command: string,
  startedAt: DateTime.Utc,
  completedAt: DateTime.Utc | null,
  end: { readonly exitCode?: number; readonly output?: string } = {},
): Event => ({
  type: "turn_item.updated",
  driver,
  turnItem: {
    ...end,
    ...about(input),
    id: TurnItemId.make(`command:${input.attemptId}:${command}`),
    nodeId: input.rootNodeId,
    parentItemId: null,
    ordinal: input.runOrdinal * 100 + 2,
    status: completedAt === null ? "running" : "completed",
    title: null,
    startedAt,
    completedAt,
    updatedAt: completedAt ?? startedAt,
    type: "command_execution",
    input: command,
  },
});

/** The turn is over. */
export const ended = (input: Input, how: "completed" | "interrupted"): Event => ({
  type: "turn.terminal",
  driver,
  providerThreadId: input.providerThread.id,
  providerTurnId: turnIdOf(input),
  runOrdinal: input.runOrdinal,
  status: how,
  failure: null,
  threadDisposition: "reusable",
});

/** The turn ended with an error. */
export const brokenOff = (
  input: Input,
  { class: kind, message }: Pick<OrchestrationV2ProviderFailure, "class" | "message">,
): Event => ({
  type: "turn.terminal",
  driver,
  providerThreadId: input.providerThread.id,
  providerTurnId: turnIdOf(input),
  runOrdinal: input.runOrdinal,
  failureItemOrdinal: input.runOrdinal * 100 + 10,
  status: "failed",
  failure: { class: kind, message, code: null, retryable: false },
  threadDisposition: "reusable",
});

/** The card in the chat that shows what the agent wants to do. */
export const requestCard = (
  input: Input,
  requestId: RuntimeRequestId,
  { what, why }: { readonly what: string; readonly why: string | undefined },
  at: DateTime.Utc,
): Event => ({
  type: "turn_item.updated",
  driver,
  turnItem: {
    ...about(input),
    id: TurnItemId.make(`item:${requestId}`),
    nodeId: NodeId.make(`node:${requestId}`),
    parentItemId: null,
    ordinal: input.runOrdinal * 100 + 1,
    status: "waiting",
    title: null,
    startedAt: at,
    completedAt: null,
    updatedAt: at,
    type: "approval_request",
    requestId,
    requestKind: "command",
    ...(what === "" ? {} : { prompt: what }),
    ...(why === undefined ? {} : { reason: why }),
  },
});

/** The card in the chat that shows the questions of the agent. */
export const questionCard = (
  input: Input,
  requestId: RuntimeRequestId,
  questions: readonly OrchestrationV2UserInputQuestion[],
  at: DateTime.Utc,
): Event => ({
  type: "turn_item.updated",
  driver,
  turnItem: {
    ...about(input),
    id: TurnItemId.make(`item:${requestId}`),
    nodeId: NodeId.make(`node:${requestId}`),
    parentItemId: null,
    ordinal: input.runOrdinal * 100 + 1,
    status: "waiting",
    title: null,
    startedAt: at,
    completedAt: null,
    updatedAt: at,
    type: "user_input_request",
    requestId,
    questions,
  },
});

/** The records by which a provider shows that it waits for a permission or an answer. */
export const requestEvents = (
  input: Input,
  session: OrchestrationV2ProviderSession,
  requestId: RuntimeRequestId,
  at: DateTime.Utc,
  // How the answer to a question comes back: to the waiting agent, or as a message in its chat.
  answered?: "live" | "message",
): readonly Event[] => {
  const nodeId = NodeId.make(`node:${requestId}`);
  return [
    {
      type: "node.updated",
      driver,
      node: {
        ...about(input),
        id: nodeId,
        parentNodeId: input.rootNodeId,
        rootNodeId: input.rootNodeId,
        kind: answered === undefined ? "approval_request" : "user_input_request",
        status: "waiting",
        countsForRun: false,
        runtimeRequestId: requestId,
        checkpointScopeId: null,
        startedAt: at,
        completedAt: null,
      },
    },
    {
      type: "runtime_request.updated",
      driver,
      threadId: input.threadId,
      runtimeRequest: {
        id: requestId,
        nodeId,
        providerTurnId: turnIdOf(input),
        nativeRequestRef: { driver, nativeId: requestId, strength: "strong" },
        kind: answered === undefined ? "command" : "user_input",
        status: "pending",
        responseCapability:
          answered === "message"
            ? { type: "message" }
            : { type: "live", providerSessionId: session.id, supportsFeedback: true },
        createdAt: at,
        resolvedAt: null,
      },
    },
  ];
};

/** The provider's side of a chat. */
export const threadOf = (
  sessionId: OrchestrationV2ProviderSession["id"],
  threadId: ThreadId,
  at: DateTime.Utc,
): OrchestrationV2ProviderThread => ({
  id: ProviderThreadId.make(`provider-thread:${threadId}`),
  driver,
  providerInstanceId: instanceId,
  providerSessionId: sessionId,
  appThreadId: threadId,
  ownerNodeId: null,
  nativeThreadRef: { driver, nativeId: `native:${threadId}`, strength: "strong" },
  nativeConversationHeadRef: null,
  status: "idle",
  firstRunOrdinal: null,
  lastRunOrdinal: null,
  handoffIds: [],
  forkedFrom: null,
  createdAt: at,
  updatedAt: at,
});
