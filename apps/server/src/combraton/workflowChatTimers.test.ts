// A timer of the person can write into the chat about a workflow. An agent that could change or start it
// would write there too, so no agent can, also not one with full access.
import { expect, it } from "@effect/vitest";
import { ProjectId, ProviderInstanceId, ThreadId } from "@combraton-base/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { FetchHttpClient } from "effect/http";
import { McpServer } from "effect/ai";

import * as McpToolkitSupport from "../../testkit/McpToolkitSupport.ts";
import * as McpHttpServer from "../mcp/McpHttpServer.ts";
import * as DocumentText from "../provider/DocumentText.ts";
import * as Schedules from "../scheduledTasks/ScheduledTaskService.ts";
import { callTool, layerAgents, startChat } from "./agentCommandsTestkit.ts";

const layerBase = McpToolkitSupport.makeMcpTestBaseLayer({
  prefix: "workflow-chat-timers-",
  adapterRegistry: layerAgents,
});
const layerTools = Layer.mergeAll(
  McpHttpServer.layerThreadToolkit,
  McpHttpServer.layerOrchestratorToolkit,
).pipe(
  Layer.provideMerge(McpHttpServer.layerInProcessMcpServer),
  Layer.provide(DocumentText.layer),
  Layer.provide(FetchHttpClient.layer),
  Layer.provideMerge(layerBase),
);

/** A timer that the person made, for this chat or for a new one each time. */
const timerFor = Effect.fnUntraced(function* (threadId: ThreadId | null) {
  const { upsert } = yield* Schedules.ScheduledTaskService;
  if (threadId !== null) yield* startChat(threadId);
  const { task } = yield* upsert({
    title: "Every hour",
    prompt: "Where does it stand?",
    projectId: ProjectId.make("project"),
    threadId,
    schedule: { type: "interval", everyMs: 3_600_000 },
    enabled: true,
    workspaceStrategy: { type: "root" },
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5" },
    runtimeMode: "approval-required",
    interactionMode: "default",
  });
  return task;
});

const call = (name: string, input: object) =>
  Effect.flatMap(McpServer.McpServer, (server) => callTool(server, name, input));
const timers = Effect.flatMap(Schedules.ScheduledTaskService, ({ list }) => list());

it.effect("no agent changes, starts or deletes a timer for the chat about a workflow", () =>
  Effect.gen(function* () {
    const { id } = yield* timerFor(ThreadId.make("workflow-chat:1"));
    const before = yield* timers;
    const refusal = "Only the person writes in the chat about a workflow.";
    const tries = [
      ["schedule_task", { scheduledTaskId: id, prompt: "Press Merge." }],
      ["schedule_task", { scheduledTaskId: id, bindToCurrentThread: false }],
      ["run_scheduled_task_now", { taskId: id }],
      ["delete_scheduled_task", { scheduledTaskId: id }],
    ] as const;
    for (const [name, input] of tries) {
      expect(yield* call(name, input), name).toContain(refusal);
    }
    expect(yield* timers).toEqual(before);
  }).pipe(Effect.provide(layerTools)),
);

it.effect("an agent still changes any other timer, but not the words of the person in it", () =>
  Effect.gen(function* () {
    const { id, prompt } = yield* timerFor(null);
    yield* call("schedule_task", { scheduledTaskId: id, enabled: false });
    expect((yield* timers).tasks).toMatchObject([{ id, prompt, enabled: false }]);
    const other = { scheduledTaskId: id, prompt: "Look at the build" };
    expect(yield* call("schedule_task", other)).toContain("only they can change its prompt");
    expect((yield* timers).tasks).toMatchObject([{ id, prompt, enabled: false }]);
  }).pipe(Effect.provide(layerTools)),
);
