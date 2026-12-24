// The chats of the app, without agents at work, for tests of what an agent may do to them.
import {
  CommandId,
  EventId,
  MessageId,
  type OrchestrationV2Command,
  type OrchestrationV2Subagent,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ThreadId,
} from "@combraton-base/contracts";
import type * as ProviderAdapter from "@combraton-base/provider-core/server/ProviderAdapter";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ProviderReplayHarness from "../../testkit/ProviderReplayHarness.ts";
import { CodexProviderCapabilities } from "../orchestration-v2/Adapters/CodexAdapterSupport.ts";
import * as CommandReceiptStore from "../orchestration-v2/CommandReceiptStore.ts";
import * as EventSink from "../orchestration-v2/EventSink.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ProviderAdapterRegistry from "../orchestration-v2/ProviderAdapterRegistry.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ServerSettings from "../serverSettings.ts";

const instanceId = ProviderInstanceId.make("codex");
/** The model of every chat here. */
const modelSelection = { instanceId, model: "gpt-5" };
/** Who sends a message. */
export const byPerson = { createdBy: "user", creationSource: "web" } as const;
/** An agent, through a tool. */
export const byAgent = { createdBy: "agent", creationSource: "mcp" } as const;
/** What the chats here may do. */
const modes = { runtimeMode: "approval-required", interactionMode: "default" } as const;

const adapter = {
  instanceId,
  driver: ProviderDriverKind.make("codex"),
  getCapabilities: () => Effect.succeed(CodexProviderCapabilities),
  planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" as const }),
  openSession: () => Effect.die("No agent works here."),
} as ProviderAdapter.ProviderAdapter["Service"];

/** The agent of all chats here. */
export const layerAgents = ProviderAdapterRegistry.layerFromAdapters([adapter]);
const layerDatabase = SqlitePersistence.layerMemory;

/** The chats. No turn really starts, so what waits in a queue stays there. */
export const layerChats = ThreadManagement.layer.pipe(
  Layer.provide(ServerSettings.layerTest()),
  Layer.provide(CommandReceiptStore.layer.pipe(Layer.provide(layerDatabase))),
  Layer.provideMerge(
    Layer.mergeAll(
      ProjectionStore.layer.pipe(
        Layer.provide(NodeCrypto.layerDigest),
        Layer.provide(layerDatabase),
      ),
      ProviderReplayHarness.layerWithRegistry({ name: "agent-commands" }, layerAgents, {
        databaseLayer: layerDatabase,
        runEffectWorker: false,
      }),
    ),
  ),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

/** Starts a chat of the person, with a turn that is about to begin. */
export const startChat = Effect.fnUntraced(function* (threadId: ThreadId) {
  const { dispatch } = yield* Orchestrator.OrchestratorV2;
  yield* dispatch({
    type: "thread.create",
    commandId: CommandId.make(`create:${threadId}`),
    threadId,
    projectId: ProjectId.make("project"),
    title: "A chat",
    modelSelection,
    ...modes,
    branch: null,
    worktreePath: null,
    ...byPerson,
  });
  yield* write(threadId, "Begin.", byPerson, { type: "start_immediately" });
});

type Message = Extract<OrchestrationV2Command, { type: "message.dispatch" }>;

/** Writes into a chat. The text is also the id of the message. */
export const write = Effect.fnUntraced(function* (
  threadId: ThreadId,
  text: string,
  by: Pick<Message, "createdBy" | "creationSource" | "senderThreadId">,
  dispatchMode: Message["dispatchMode"] = { type: "queue_after_active" },
) {
  yield* (yield* Orchestrator.OrchestratorV2).dispatch({
    type: "message.dispatch",
    commandId: CommandId.make(`${threadId}:${text}`),
    threadId,
    messageId: MessageId.make(`${threadId}:${text}`),
    text,
    attachments: [],
    dispatchMode,
    ...by,
  });
});

/** Hands a task to a sub agent of a chat, and gives the task. */
export const delegate = Effect.fnUntraced(function* (parentThreadId: ThreadId) {
  const { dispatch, getThreadRecords } = yield* Orchestrator.OrchestratorV2;
  const [turn] = (yield* getThreadRecords(parentThreadId, ["runs"])).runs;
  if (turn === undefined || turn.rootNodeId === null) throw new Error("The chat has a turn.");
  yield* dispatch({
    type: "delegated_task.request",
    commandId: CommandId.make("delegate"),
    parentThreadId,
    parentRunId: turn.id,
    parentNodeId: turn.rootNodeId,
    task: "Look for the bird",
    completionWake: "settled_only",
    modelSelection,
    ...modes,
    ...byAgent,
  });
  const [task] = (yield* getThreadRecords(parentThreadId, ["subagents"])).subagents;
  if (task === undefined || task.childThreadId === null) throw new Error("The task has a chat.");
  return { ...task, childThreadId: task.childThreadId };
});

/** The sub agent has told the chat above what came out. */
export const report = Effect.fnUntraced(function* (
  threadId: ThreadId,
  task: OrchestrationV2Subagent,
) {
  const now = yield* DateTime.now;
  const payload = { ...task, status: "completed", result: "Found it", completedAt: now } as const;
  const id = EventId.make("reports");
  yield* (yield* EventSink.EventSinkV2).write({
    events: [{ id, type: "subagent.updated", threadId, occurredAt: now, payload }],
  });
});
