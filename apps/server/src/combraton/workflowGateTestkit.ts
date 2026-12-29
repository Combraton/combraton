// Asks the whole server for agents, over its real wire, what an agent in the chat about a workflow gets.
import { NodeHttpServer } from "@effect/platform-node";
import { EnvironmentId, ProviderInstanceId, ThreadId } from "@combraton-base/contracts";
import { COMBRATON_MCP_TOOL_NAMES } from "@combraton-base/shared/combratonMcpToolPresentation";
import { WorkflowProposing, WorkflowReading } from "@combraton/server";
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { HttpBody, HttpClient, HttpClientRequest, HttpRouter } from "effect/http";

import type { McpCapability } from "../mcp/McpInvocationContext.ts";
import * as McpSessionRegistry from "../mcp/McpSessionRegistry.ts";
import * as McpSessionRegistryTestkit from "../mcp/McpSessionRegistry.testkit.ts";

/**
 * All that this agent is given, written out here a second time on purpose. When a tool is added, somebody
 * has to decide here whether it is one that only reads: nothing that changes anything may stand here.
 * "propose_change" saves a proposal, which does nothing before a person applies it.
 */
const allThatItHas = [
  "propose_change",
  "workflow_drawing",
  "workflow_file",
  "workflow_files",
  "workflow_state",
  "workflow_step",
  "workflow_step_chat",
];

/** The key of a chat is its id here, and every key has all that a chat can have. */
const layerKeys = Layer.effect(
  McpSessionRegistry.McpSessionRegistry,
  Effect.map(McpSessionRegistry.McpSessionRegistry, (none) =>
    McpSessionRegistry.McpSessionRegistry.of({
      ...none,
      resolve: Effect.fnUntraced(function* (token) {
        return yield* Effect.succeed({
          environmentId: EnvironmentId.make("environment-1"),
          requestNamespace: `chat:${token}`,
          thread: {
            threadId: ThreadId.make(token.replace("-key-", ":")),
            providerSessionId: `session:${token}`,
            providerInstanceId: ProviderInstanceId.make("codex"),
          },
          client: undefined,
          capabilities: new Set<McpCapability>([
            "preview",
            "orchestration",
            "worktree",
            "device",
            "pull-requests",
            "issues",
            "background-wait",
          ]),
          issuedAt: 1,
        } as const);
      }),
    }),
  ),
).pipe(Layer.provide(McpSessionRegistryTestkit.layer));

const nothing = () => Effect.succeed("Nothing.");
const layerNoWork = Layer.merge(
  Layer.succeed(WorkflowReading, {
    state: nothing,
    step: nothing,
    stepChat: nothing,
    drawing: nothing,
    files: nothing,
    file: nothing,
  }),
  Layer.succeed(WorkflowProposing, { guide: nothing, propose: nothing }),
);

/** What the server for agents needs of ours, besides the memory. */
export const layerWithKeys = Layer.mergeAll(layerKeys, layerNoWork);

const asJson = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

interface Answer {
  readonly result?: { readonly tools?: readonly { readonly name: string }[] };
  readonly error?: { readonly code: number; readonly message: string };
}

const _meta = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientCapabilities": {},
  "io.modelcontextprotocol/clientInfo": { name: "an agent", version: "1" },
};

/** Sends one request with the key of a chat. */
const sendAs = (key: string, more: Readonly<Record<string, string>> = {}) =>
  Effect.fnUntraced(function* (method: string, params: Readonly<Record<string, unknown>> = {}) {
    const { name } = params;
    const response = yield* (yield* HttpClient.HttpClient)
      .pipe(HttpClient.mapRequest(HttpClientRequest.bearerToken(key)))
      .post("/mcp", {
        headers: {
          accept: "application/json, text/event-stream",
          "mcp-method": method,
          "mcp-protocol-version": "2026-07-28",
          ...(typeof name === "string" ? { "mcp-name": name } : {}),
          ...more,
        },
        body: HttpBody.text(
          asJson({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta } }),
          "application/json",
        ),
      });
    return (yield* response.json) as Answer;
  });

const listOf = Effect.fnUntraced(function* (key: string, more?: Readonly<Record<string, string>>) {
  const { result, error } = yield* sendAs(key, more)("tools/list");
  expect(error).toBeUndefined();
  return (result?.tools ?? []).map(({ name }) => name).toSorted();
});

/** The names in this list that the server knows for this chat. It says of the others that they do not exist. */
const knownOf = Effect.fnUntraced(function* (key: string, names: readonly string[]) {
  const send = sendAs(key);
  const unknown = yield* send("tools/call", { name: "no_such_tool", arguments: {} });
  expect(unknown.error).toBeDefined();
  const known: string[] = [];
  for (const name of names) {
    const { error } = yield* send("tools/call", { name, arguments: {} });
    const same = error?.message.replaceAll(name, "no_such_tool") === unknown.error?.message;
    if (!same || error?.code !== unknown.error?.code) known.push(name);
  }
  return known.toSorted();
});

const workflowChat = "workflow-chat-key-1";
const forAPerson = [
  "applyProposal",
  "combraton.applyProposal",
  "apply_proposal",
  "takeBackProposal",
  "dismissProposal",
  "changeWorkflow",
  "changePlan",
];
/** How the programs of the agents ask for a shorter list. */
const shorter = [
  {},
  { "combraton-tool-exposure": "deferred" },
  { "combraton-tool-exposure": "deferred-proxy" },
];

/** Goes through all tools of the server, as an agent in the chat about a workflow and as any other one. */
export const onlyReadsItsWork = Effect.fn("onlyReadsItsWork")(
  function* <E, R>(layerServer: Layer.Layer<never, E, R>) {
    yield* HttpRouter.serve(layerServer, { disableListenLog: true, disableLogger: true }).pipe(
      Layer.build,
    );
    for (const more of shorter) expect(yield* listOf(workflowChat, more)).toEqual(allThatItHas);
    // Codex asks a second time, for tools that must not wait. None of these is there.
    expect(yield* listOf(workflowChat, { "combraton-direct-tools": "1" })).toEqual([]);

    const normal = yield* listOf("a-normal-chat");
    expect(normal).toContain("combraton_thread_send");
    // Every tool that the app has words for. Without words a tool does not compile.
    const all = [...new Set([...COMBRATON_MCP_TOOL_NAMES, ...normal])];
    expect(all.length).toBeGreaterThan(100);
    expect(yield* knownOf(workflowChat, all)).toEqual(allThatItHas);
    for (const method of ["resources/list", "resources/templates/list", "prompts/list"]) {
      const { result } = yield* sendAs(workflowChat)(method);
      expect(
        Object.values(result ?? {}).filter((one) => Array.isArray(one) && one.length > 0),
      ).toEqual([]);
    }

    for (const other of ["a-normal-chat", "drawing-key-1", "drawing-copy-key-1"]) {
      for (const more of shorter) {
        const names = yield* listOf(other, more);
        expect(names.filter((name) => allThatItHas.includes(name))).toEqual([]);
      }
      expect(yield* knownOf(other, allThatItHas)).toEqual([]);
    }
    // What a person does with a proposal is a tool in no chat, also not in this one.
    for (const chat of [workflowChat, "a-normal-chat", "drawing-key-1", "drawing-copy-key-1"]) {
      expect(yield* knownOf(chat, forAPerson)).toEqual([]);
    }
    // An agent that looks for a tool is told of none that it does not have.
    for (const more of shorter.slice(1)) {
      const input = { name: "tool_search", arguments: { query: "workflow_step_chat memory_ask" } };
      const found = asJson(yield* sendAs("a-normal-chat", more)("tools/call", input));
      expect(found).toContain("memory_ask");
      expect(found).not.toMatch(/"name\\*":\\*"workflow_/);
    }
  },
  Effect.scoped,
  Effect.provide(NodeHttpServer.layerTest),
);
