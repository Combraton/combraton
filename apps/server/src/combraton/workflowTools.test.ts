// The tools of the chat about a workflow, as an agent calls them, and who else can call them.
import { expect, it } from "@effect/vitest";
import { CallError } from "@combraton/drawing/views";
import { WorkflowProposing, WorkflowReading } from "@combraton/server";
import { EnvironmentId, ProviderInstanceId, ThreadId } from "@combraton-base/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { McpSchema, McpServer } from "effect/ai";

import * as McpToolkitSupport from "../../testkit/McpToolkitSupport.ts";
import * as McpHttpServer from "../mcp/McpHttpServer.ts";
import * as McpInvocationContext from "../mcp/McpInvocationContext.ts";
import { liveThreadShell } from "../mcp/McpToolAccess.testkit.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { layerWorkflowTools, WorkflowChatToolkit } from "./workflowTools.ts";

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
/** Only here a program works that none of our agents is. */
const ofAnother = "workflow-chat:of-another-program";
const agentIn = (chat: string) =>
  ProviderInstanceId.make(chat === ofAnother ? "another-program" : "codex");

/** What was asked of the work, or proposed for it, and by which chat. */
const makeWork = (asked: unknown[]) => {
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
  return Layer.merge(
    Layer.succeed(WorkflowReading, {
      state: answer("state"),
      step: answer("step"),
      stepChat: answer("stepChat"),
      drawing: answer("drawing"),
      files: answer("files"),
      file: answer("file"),
    }),
    Layer.succeed(WorkflowProposing, {
      guide: (chatId) => answer("guide")(chatId, {}),
      propose: answer("propose"),
    }),
  );
};

const layerApp = Layer.effect(
  ThreadManagement.ThreadManagementService,
  Effect.map(ThreadManagement.ThreadManagementService, (real) =>
    ThreadManagement.ThreadManagementService.of({
      ...real,
      getThreadShell: (id) =>
        Effect.succeed({ ...liveThreadShell(id), providerInstanceId: agentIn(id) }),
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
        providerInstanceId: agentIn(chat),
      },
      client: undefined,
      capabilities: new Set<McpInvocationContext.McpCapability>(),
      issuedAt: 1,
    }),
    Effect.provideService(McpSchema.McpServerClient, mcpClient),
    // Without the gate around them, so this shows what the tools themselves do.
    Effect.provide(
      McpHttpServer.toolkitRegistration(WorkflowChatToolkit, layerWorkflowTools).pipe(
        Layer.provideMerge(McpHttpServer.layerInProcessMcpServer),
        Layer.provide(makeWork(asked)),
        Layer.provide(layerApp),
      ),
    ),
  );

const workflow = { steps: [{ id: "build" }, { id: "tests", command: "npm run test:all" }] };
const calls = [
  ["propose_change", {}, "guide", {}],
  [
    "propose_change",
    { workflow, why: "All tests." },
    "propose",
    { agent: "codex", workflow, why: "All tests." },
  ],
  ["propose_change", { workflow }, "propose", { agent: "codex", workflow, why: "" }],
  ["workflow_state", {}, "state", {}],
  ["workflow_step", { step: "build", path: "second" }, "step", { stepId: "build", path: "second" }],
  ["workflow_step_chat", { step: "build", part: 2 }, "stepChat", { stepId: "build", part: 2 }],
  ["workflow_step_chat", {}, "stepChat", {}],
  ["workflow_drawing", { part: 1 }, "drawing", { part: 1 }],
  ["workflow_files", { path: "first" }, "files", { path: "first" }],
  ["workflow_file", { file: "src/a.ts", part: 2 }, "file", { file: "src/a.ts", part: 2 }],
  ["workflow_file", {}, "file", {}],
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

/** What a tool takes, where it is not a step, a path of the run and a part. */
const inputs: Readonly<Record<string, readonly string[]>> = {
  propose_change: ["workflow", "why"],
  // A path in the copy of the chat that calls. The tests of the reading try every way out of it.
  workflow_file: ["file", "part"],
};

it.effect("no input can name another chat or another work", () =>
  Effect.gen(function* () {
    const asked: unknown[] = [];
    const others = { chatId: "drawing:1", threadId: "drawing:1", workId: "work-2", runId: "run-2" };
    yield* Effect.exit(callFrom(ours, asked, "workflow_state", others));
    for (const one of asked) expect(one).toEqual(["state", ours, {}]);
    for (const { name: tool, parametersSchema } of Object.values(WorkflowChatToolkit.tools)) {
      const known = inputs[tool] ?? ["step", "path", "part"];
      const names = Object.keys(parametersSchema.fields);
      expect(names.filter((name) => !known.includes(name))).toEqual([]);
    }
  }),
);

it("the tool that proposes says who chooses a model and an effort: the person alone", () => {
  const says = WorkflowChatToolkit.tools.propose_change.description;
  expect(says).toContain('A new step has no "model" and no "effort", unless the person named one');
  expect(says).toContain("A step that is there keeps its agent, model and effort");
});

it.effect("a proposal names its agent by the key of the chat, and only one that we know", () =>
  Effect.gen(function* () {
    const asked: unknown[] = [];
    const says = { workflow, agent: "claude", proposedBy: "person", basedOn: 3, apply: true };
    yield* Effect.exit(callFrom(ours, asked, "propose_change", says));
    for (const one of asked) {
      expect(one).toEqual(["propose", ours, { agent: "codex", workflow, why: "" }]);
    }
    const none: unknown[] = [];
    const { text } = yield* callFrom(ofAnother, none, "propose_change", { workflow });
    expect(text).toContain("No drawing knows an agent like you.");
    expect(none).toEqual([]);
  }),
);
