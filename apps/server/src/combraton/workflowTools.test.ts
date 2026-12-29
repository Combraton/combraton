// The five tools of the chat about a workflow, as an agent calls them, and who else can call them.
import { expect, it } from "@effect/vitest";
import { CallError } from "@combraton/drawing/views";
import { WorkflowReading } from "@combraton/server";
import { EnvironmentId, ProviderInstanceId, ThreadId } from "@combraton-base/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { McpSchema, McpServer } from "effect/ai";

import * as McpToolkitSupport from "../../testkit/McpToolkitSupport.ts";
import * as McpHttpServer from "../mcp/McpHttpServer.ts";
import * as McpInvocationContext from "../mcp/McpInvocationContext.ts";
import { liveThreadShell } from "../mcp/McpToolAccess.testkit.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { layerWorkflowTools, WorkflowReadingToolkit } from "./workflowTools.ts";

const clientInfo = { name: "an agent", version: "1" };
const mcpClient = McpSchema.McpServerClient.of({
  clientId: 1,
  protocolVersion: "2025-06-18",
  clientCapabilities: {},
  clientInfo,
  initializePayload: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo },
  getClient: Effect.die("Not used here."),
});

const ours = "workflow-chat:1";

/** What was asked of the work, and by which chat. */
const makeReading = (asked: unknown[]) => {
  const answer = (name: string) => (chatId: string, how: object) =>
    Effect.suspend(() => {
      asked.push([name, chatId, how]);
      return chatId === ours
        ? Effect.succeed(`The ${name}`)
        : Effect.fail(
            new CallError({
              reason: "wrongInput",
              message: "This chat is about no workflow.",
              nextAction: "Go on without this tool.",
            }),
          );
    });
  return Layer.succeed(WorkflowReading, {
    state: answer("state"),
    step: answer("step"),
    stepChat: answer("stepChat"),
    drawing: answer("drawing"),
    files: answer("files"),
  });
};

const layerApp = Layer.effect(
  ThreadManagement.ThreadManagementService,
  Effect.map(ThreadManagement.ThreadManagementService, (real) =>
    ThreadManagement.ThreadManagementService.of({
      ...real,
      getThreadShell: (id) => Effect.succeed(liveThreadShell(id)),
    }),
  ),
).pipe(Layer.provideMerge(McpToolkitSupport.makeMcpTestBaseLayer({ name: "workflow-tools" })));

/** Calls a tool as the agent in this chat does, and gives what it reads. */
const callFrom = (chat: string, asked: unknown[], name: string, input: Record<string, unknown>) =>
  Effect.gen(function* () {
    const server = yield* McpServer.McpServer;
    const { content, isError } = yield* server.callTool({ name, arguments: input });
    const text = content.map((part) => (part.type === "text" ? part.text : "")).join("");
    return { text, isError };
  }).pipe(
    Effect.provideService(McpInvocationContext.McpInvocationContext, {
      environmentId: EnvironmentId.make("environment-1"),
      requestNamespace: "session-1",
      thread: {
        threadId: ThreadId.make(chat),
        providerSessionId: "session-1",
        providerInstanceId: ProviderInstanceId.make("codex"),
      },
      client: undefined,
      capabilities: new Set<McpInvocationContext.McpCapability>(),
      issuedAt: 1,
    }),
    Effect.provideService(McpSchema.McpServerClient, mcpClient),
    // Without the gate around them, so this shows what the tools themselves do.
    Effect.provide(
      McpHttpServer.toolkitRegistration(WorkflowReadingToolkit, layerWorkflowTools).pipe(
        Layer.provideMerge(McpHttpServer.layerInProcessMcpServer),
        Layer.provide(makeReading(asked)),
        Layer.provide(layerApp),
      ),
    ),
  );

const calls = [
  ["workflow_state", {}, "state", {}],
  ["workflow_step", { step: "build", path: "second" }, "step", { stepId: "build", path: "second" }],
  ["workflow_step_chat", { step: "build", part: 2 }, "stepChat", { stepId: "build", part: 2 }],
  ["workflow_step_chat", {}, "stepChat", {}],
  ["workflow_drawing", { part: 1 }, "drawing", { part: 1 }],
  ["workflow_files", { path: "first" }, "files", { path: "first" }],
] as const;

it.effect.each(calls)("%s with %j reads the work of its own chat", ([name, input, read, how]) =>
  Effect.gen(function* () {
    const asked: unknown[] = [];
    expect((yield* callFrom(ours, asked, name, input)).text).toContain(`The ${read}`);
    expect(asked).toEqual([[read, ours, how]]);
  }),
);

it.effect.each(["thread-1", "drawing:1", "drawing-copy:1", "workflow-chat:another"])(
  "every one of them refuses the chat %s by itself",
  (chat) =>
    Effect.gen(function* () {
      for (const [name, input] of calls) {
        const { text } = yield* callFrom(chat, [], name, input);
        expect(text).toContain("This chat is about no workflow. Go on without this tool.");
      }
    }),
);

it.effect("no input can name another chat or another work", () =>
  Effect.gen(function* () {
    const asked: unknown[] = [];
    const others = { chatId: "drawing:1", threadId: "drawing:1", workId: "work-2", runId: "run-2" };
    yield* Effect.exit(callFrom(ours, asked, "workflow_state", others));
    for (const one of asked) expect(one).toEqual(["state", ours, {}]);
    for (const { parametersSchema } of Object.values(WorkflowReadingToolkit.tools)) {
      const names = Object.keys(parametersSchema.fields);
      expect(names.filter((name) => !["step", "path", "part"].includes(name))).toEqual([]);
    }
  }),
);
