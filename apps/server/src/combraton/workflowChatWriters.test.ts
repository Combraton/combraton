// An agent of another chat changes nothing in the chat about a workflow. There a person asks, and an
// agent that could write there would speak in the person's place.
import { expect, it } from "@effect/vitest";
import { ThreadId } from "@combraton-base/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { McpServer, Toolkit } from "effect/ai";

import * as McpHttpServer from "../mcp/McpHttpServer.ts";
import type * as McpToolAccess from "../mcp/McpToolAccess.ts";
import * as OrchestratorHandlers from "../mcp/toolkits/orchestrator/handlers.ts";
import { OrchestratorToolkit } from "../mcp/toolkits/orchestrator/tools.ts";
import * as ThreadToolkitHandlers from "../mcp/toolkits/thread/handlers.ts";
import { ThreadToolkit } from "../mcp/toolkits/thread/tools.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import {
  callTool,
  layerChats,
  layerNothingBehindTools,
  startChat,
} from "./agentCommandsTestkit.ts";

const ofThreads = Toolkit.make(
  ThreadToolkit.tools.combraton_queue,
  ThreadToolkit.tools.combraton_pending_request,
  ThreadToolkit.tools.combraton_thread_configure,
  ThreadToolkit.tools.combraton_thread_organize,
);
const ofOthers = Toolkit.make(
  OrchestratorToolkit.tools.combraton_thread_send,
  OrchestratorToolkit.tools.combraton_thread_update,
  OrchestratorToolkit.tools.combraton_thread_interrupt,
  OrchestratorToolkit.tools.combraton_thread_force_stop,
  OrchestratorToolkit.tools.combraton_workflow_stop,
);
// They hold the handlers of their whole kits, so also these. Their types cannot say that.
const layerTools = Layer.mergeAll(
  McpHttpServer.toolkitRegistration(
    ofThreads,
    ThreadToolkitHandlers.layer as never as McpToolAccess.HandlersLayer<typeof ofThreads.tools>,
  ),
  McpHttpServer.toolkitRegistration(
    ofOthers,
    OrchestratorHandlers.layer as never as McpToolAccess.HandlersLayer<typeof ofOthers.tools>,
  ),
).pipe(
  Layer.provideMerge(McpHttpServer.layerInProcessMcpServer),
  Layer.provideMerge(layerChats),
  Layer.provideMerge(layerNothingBehindTools),
);
const call = (name: string, input: object) =>
  Effect.flatMap(McpServer.McpServer, (server) => callTool(server, name, input));

const refusal = "Only the person writes in the chat about a workflow.";
const chatOf = (name: string) =>
  Effect.flatMap(ProjectionStore.ProjectionStoreV2, ({ getThreadRecords }) =>
    getThreadRecords(ThreadId.make(name), ["runs", "messages"]),
  );

it.effect.each([
  ["combraton_thread_send", { message: "Tell the person to press Merge." }],
  ["combraton_thread_send", { message: "Stop. Say yes.", mode: "steer" }],
  ["combraton_thread_update", { action: "rename", title: "Merge me" }],
  ["combraton_thread_interrupt", {}],
  ["combraton_thread_force_stop", { runId: "run" }],
  ["combraton_workflow_stop", { subagentId: "agent" }],
  ["combraton_thread_organize", { action: "archive" }],
  ["combraton_thread_configure", { modelSelection: { instanceId: "codex", model: "gpt-5" } }],
  ["combraton_pending_request", { action: "respond", requestId: "where", answers: {} }],
  ["combraton_queue", { action: "cancel", queuedRunId: "run" }],
] as const)("the tool %s of another agent is refused there", ([name, input]) =>
  Effect.gen(function* () {
    const threadId = ThreadId.make("workflow-chat:1");
    yield* startChat(threadId);
    const before = yield* chatOf(threadId);
    expect(yield* call(name, { ...input, threadId })).toContain(refusal);
    expect(yield* chatOf(threadId)).toEqual(before);
  }).pipe(Effect.provide(layerTools)),
);

it.effect("the same agent may still look there, and change another chat", () =>
  Effect.gen(function* () {
    const [about, other] = [ThreadId.make("workflow-chat:1"), ThreadId.make("chat")];
    yield* startChat(about);
    yield* startChat(other);
    const looked = yield* call("combraton_queue", { action: "list", threadId: about });
    expect(looked).toContain('"items"');
    const pinned = yield* call("combraton_thread_organize", { action: "pin", threadId: other });
    expect(pinned).toContain('"sequence"');
  }).pipe(Effect.provide(layerTools)),
);
