// What an agent can do with the words of the person, and with a question that it answers itself.
import { expect, it } from "@effect/vitest";
import {
  CommandId,
  EnvironmentId,
  EventId,
  type OrchestrationV2DomainEvent,
  RuntimeRequestId,
  ThreadId,
  TurnItemId,
} from "@combraton-base/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { McpSchema, McpServer, Toolkit } from "effect/ai";

import * as McpHttpServer from "../mcp/McpHttpServer.ts";
import * as McpInvocationContext from "../mcp/McpInvocationContext.ts";
import type * as McpToolAccess from "../mcp/McpToolAccess.ts";
import * as ThreadToolkitHandlers from "../mcp/toolkits/thread/handlers.ts";
import { ThreadToolkit } from "../mcp/toolkits/thread/tools.ts";
import * as EventSink from "../orchestration-v2/EventSink.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import { queuedRunsInDeliveryOrder } from "../orchestration-v2/QueuedRunOrder.ts";
import {
  byAgent,
  byPerson,
  delegate,
  layerChats,
  report,
  startChat,
  write,
} from "./agentCommandsTestkit.ts";

const agent: McpInvocationContext.McpInvocationScope = {
  environmentId: EnvironmentId.make("environment"),
  requestNamespace: "client:agent",
  thread: undefined,
  client: { sessionId: "agent", label: "Claude Code", access: "approval-required" },
  capabilities: new Set(["orchestration"]),
  issuedAt: 0,
};
const clientInfo = { name: "an agent", version: "1" };
const mcpClient = McpSchema.McpServerClient.of({
  clientId: 1,
  protocolVersion: "2025-06-18",
  clientCapabilities: {},
  clientInfo,
  initializePayload: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo },
  getClient: Effect.die("Not used here."),
});

type QueueTool = Pick<typeof ThreadToolkit.tools, "combraton_queue">;

/** Calls the real tool for the queue as an agent does, and gives the text that the agent reads. */
const callQueue = Effect.fnUntraced(
  function* (input: object) {
    const server = yield* McpServer.McpServer;
    const { content } = yield* server.callTool({
      name: "combraton_queue",
      arguments: { ...input },
    });
    return content.map((part) => (part.type === "text" ? part.text : "")).join("");
  },
  Effect.provideService(McpInvocationContext.McpInvocationContext, agent),
  Effect.provideService(McpSchema.McpServerClient, mcpClient),
  Effect.provide(
    McpHttpServer.toolkitRegistration(
      Toolkit.make(ThreadToolkit.tools.combraton_queue),
      // It holds the handlers of the whole kit, so also this one. Its type cannot say that.
      ThreadToolkitHandlers.layer as never as McpToolAccess.HandlersLayer<QueueTool>,
    ).pipe(Layer.provideMerge(McpHttpServer.layerInProcessMcpServer)),
  ),
);

const chat = ThreadId.make("chat");
const [first, words, last] = ["The first of an agent", "Mind the owl.", "The last of an agent"];

/** What waits in a chat, in its order. */
const waitingIn = Effect.fnUntraced(function* (threadId: ThreadId) {
  const { getThreadRecords } = yield* ProjectionStore.ProjectionStoreV2;
  const records = yield* getThreadRecords(threadId, ["runs", "messages"]);
  return queuedRunsInDeliveryOrder(records).map(({ id, userMessageId }) => ({
    id,
    text: records.messages.find((message) => message.id === userMessageId)?.text ?? "",
  }));
});

type Row = readonly [
  name: string,
  action: string,
  text: string,
  more: { readonly text?: string; readonly before?: string | null },
  after?: readonly string[],
];

it.effect.each<Row>([
  ["does not change", "edit", words, { text: "Forget the owl." }],
  ["does not remove", "cancel", words, {}],
  ["does not move", "reorder", words, { before: null }],
  ["does not hand over early", "promote_to_steer", words, {}],
  ["puts nothing in front of", "reorder", last, { before: words }],
  ["hands nothing over before", "promote_to_steer", last, {}],
  ["may change its own beside", "edit", last, { text: "Better" }, [first, words, "Better"]],
  ["may remove its own beside", "cancel", first, {}, [words, last]],
  ["may put its own behind", "reorder", first, { before: null }, [words, last, first]],
])("an agent %s the waiting words of the person", ([, action, text, { before, ...more }, after]) =>
  Effect.gen(function* () {
    yield* startChat(chat);
    yield* write(chat, first, byAgent);
    yield* write(chat, words, byPerson);
    yield* write(chat, last, byAgent);
    const queue = yield* waitingIn(chat);
    expect(queue.map((one) => one.text)).toEqual([first, words, last]);
    const idOf = (name: string) => queue.find((one) => one.text === name)?.id;
    const answer = yield* callQueue({
      action,
      threadId: chat,
      queuedRunId: idOf(text),
      targetRunId: "the turn at work",
      ...(before === undefined ? {} : { beforeRunId: before === null ? null : idOf(before) }),
      ...more,
    });
    const refusal = "Only the user can change, move, remove or overtake a message that they wrote.";
    if (after === undefined) expect(answer).toContain(refusal);
    else expect(answer).not.toContain(refusal);
    expect((yield* waitingIn(chat)).map((one) => one.text)).toEqual(after ?? [first, words, last]);
  }).pipe(Effect.provide(layerChats)),
);

const stepChats = ["drawing:step", "drawing-copy:step", "workflow-chat:work"].map((name) =>
  ThreadId.make(name),
);
const changes = [
  { action: "edit", text: "Forget the owl." },
  { action: "cancel" },
  { action: "reorder", beforeRunId: null },
  { action: "promote_to_steer", targetRunId: "the turn at work" },
] as const;

it.effect.each(
  stepChats.flatMap((step) => changes.map((change) => ({ step, action: change.action, change }))),
)("in $step an agent cannot $action what waits, whoever wrote it", ({ step, change }) =>
  Effect.gen(function* () {
    yield* startChat(step);
    yield* write(step, words, byPerson);
    yield* write(step, last, byAgent);
    const queue = yield* waitingIn(step);
    for (const { id } of queue) {
      const answer = yield* callQueue({ ...change, threadId: step, queuedRunId: id });
      expect(answer).toContain("Only the person changes what waits in the chat of a step.");
    }
    expect(yield* waitingIn(step)).toEqual(queue);
    // To look is still allowed.
    expect(yield* callQueue({ action: "list", threadId: step })).toContain(words);
  }).pipe(Effect.provide(layerChats)),
);

it.effect.each(stepChats)("the person changes their own waiting message in %s", (step) =>
  Effect.gen(function* () {
    yield* startChat(step);
    yield* write(step, words, byPerson);
    yield* write(step, last, byPerson);
    const { dispatch } = yield* Orchestrator.OrchestratorV2;
    const [mine, other] = yield* waitingIn(step);
    if (mine === undefined || other === undefined) throw new Error("Both messages wait.");
    const change = (name: string) => ({ commandId: CommandId.make(name), threadId: step });
    yield* dispatch({
      ...change("edit"),
      type: "queued-run.edit",
      runId: mine.id,
      text: "Mind both owls.",
    });
    yield* dispatch({ ...change("cancel"), type: "queued-run.cancel", runId: other.id });
    expect(yield* waitingIn(step)).toEqual([{ id: mine.id, text: "Mind both owls." }]);
  }).pipe(Effect.provide(layerChats)),
);

const requestId = RuntimeRequestId.make("where");

/** A sub agent of the chat that has ended its turn with an open question. */
const subAgentWithQuestion = Effect.gen(function* () {
  yield* startChat(chat);
  const task = yield* delegate(chat);
  yield* report(chat, task);
  const threadId = task.childThreadId;
  const { getThreadRecords } = yield* ProjectionStore.ProjectionStoreV2;
  const [run] = (yield* getThreadRecords(threadId, ["runs"])).runs;
  const now = yield* DateTime.now;
  const about = { threadId, runId: run!.id, nodeId: run!.rootNodeId!, occurredAt: now };
  const events: readonly OrchestrationV2DomainEvent[] = [
    {
      ...about,
      id: EventId.make("asks"),
      type: "runtime-request.updated",
      payload: {
        id: requestId,
        nodeId: about.nodeId,
        providerTurnId: null,
        nativeRequestRef: null,
        kind: "user_input",
        status: "pending",
        responseCapability: { type: "message" },
        createdAt: now,
        resolvedAt: null,
      },
    },
    {
      ...about,
      id: EventId.make("card"),
      type: "turn-item.updated",
      payload: {
        id: TurnItemId.make("card"),
        threadId,
        runId: about.runId,
        nodeId: about.nodeId,
        providerThreadId: null,
        providerTurnId: null,
        nativeItemRef: null,
        parentItemId: null,
        ordinal: 101,
        status: "waiting",
        title: null,
        startedAt: now,
        completedAt: null,
        updatedAt: now,
        type: "user_input_request",
        requestId,
        questions: [{ id: "where", header: "Where", question: "Where?", options: [] }],
      },
    },
  ];
  yield* (yield* EventSink.EventSinkV2).write({ events });
  return threadId;
});

it.effect.each([
  ["an agent", byAgent, byAgent],
  // The page's socket names the person. What an older caller sends names nobody.
  ["the person", byPerson, { createdBy: "user", creationSource: "server" }],
  ["nobody", {}, { createdBy: "user", creationSource: "server" }],
] as const)("the chat above gets the result after %s answered its sub agent", ([, by, saved]) =>
  Effect.gen(function* () {
    const threadId = yield* subAgentWithQuestion;
    const { dispatch } = yield* Orchestrator.OrchestratorV2;
    yield* dispatch({
      type: "runtime-request.respond",
      commandId: CommandId.make("answer"),
      threadId,
      requestId,
      answers: { where: "In the tree" },
      ...by,
    });
    const { getThreadRecords } = yield* ProjectionStore.ProjectionStoreV2;
    const { runs, messages } = yield* getThreadRecords(threadId, ["runs", "messages"]);
    expect(messages.at(-1)).toMatchObject({ id: "async-answer:where", ...saved });
    // The turn that reads the answer is a task of the chat above, which waits for its result.
    const { subagents } = yield* getThreadRecords(chat, ["subagents"]);
    expect(subagents.map(({ id }) => id)).toContain(runs.at(-1)?.delegatedTaskId);
  }).pipe(Effect.provide(layerChats)),
);
