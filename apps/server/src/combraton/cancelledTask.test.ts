// What stays in the chat of a sub agent when the agent above it cancels its task.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { EnvironmentId, ProviderInstanceId, ThreadId } from "@combraton-base/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as McpToolkitSupport from "../../testkit/McpToolkitSupport.ts";
import type { McpInvocationScope } from "../mcp/McpInvocationContext.ts";
import * as OrchestratorMcpService from "../mcp/OrchestratorMcpService.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import {
  byAgent,
  byPerson,
  delegate,
  layerAgents,
  report,
  startChat,
  write,
} from "./agentCommandsTestkit.ts";

const chat = ThreadId.make("chat");
const scope: McpInvocationScope = {
  environmentId: EnvironmentId.make("environment"),
  requestNamespace: "provider-session:above",
  thread: {
    threadId: chat,
    providerSessionId: "provider-session:above",
    providerInstanceId: ProviderInstanceId.make("codex"),
  },
  client: undefined,
  capabilities: new Set(["orchestration"]),
  issuedAt: 0,
};

const layerTools = OrchestratorMcpService.layer.pipe(
  Layer.provideMerge(
    McpToolkitSupport.makeMcpTestBaseLayer({
      name: "cancelled-task",
      adapterRegistry: layerAgents,
    }),
  ),
  Layer.provideMerge(NodeServices.layer),
);

it.effect("a cancelled task leaves only what the person wrote in the queue of its chat", () =>
  Effect.gen(function* () {
    const { getThreadRecords } = yield* Orchestrator.OrchestratorV2;
    yield* startChat(chat);
    const { childThreadId, ...task } = yield* delegate(chat);
    // What is written after the report is a new task of the chat above, whoever wrote it.
    yield* report(chat, { ...task, childThreadId });
    yield* write(childThreadId, "Look in the tree too.", { ...byAgent, senderThreadId: chat });
    yield* write(childThreadId, "Mind the owl.", byPerson);
    const { subagents } = yield* getThreadRecords(chat, ["subagents"]);
    expect(subagents).toHaveLength(3);
    const { cancelTask } = yield* OrchestratorMcpService.OrchestratorMcpService;
    yield* Effect.forEach(subagents, ({ id }) =>
      cancelTask(scope, { taskId: id, clientRequestId: `cancel ${id}` }),
    );
    const { runs, messages } = yield* getThreadRecords(childThreadId, ["runs", "messages"]);
    const waiting = runs.filter(({ status }) => status === "queued");
    expect(waiting.map((run) => messages.find(({ id }) => id === run.userMessageId)?.text)).toEqual(
      ["Mind the owl."],
    );
  }).pipe(Effect.provide(layerTools)),
);
