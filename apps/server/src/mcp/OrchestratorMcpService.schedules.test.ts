import { expect, it } from "@effect/vitest";
import { EnvironmentId, ProjectId, ProviderInstanceId } from "@combraton-base/contracts";
import * as Effect from "effect/Effect";

import * as McpToolkitSupport from "../../testkit/McpToolkitSupport.ts";
import { descriptorOf } from "../peer/PeerLinks.testkit.ts";
import * as Schedules from "../scheduledTasks/ScheduledTaskService.ts";
import type { McpInvocationScope } from "./McpInvocationContext.ts";
import * as Mcp from "./OrchestratorMcpService.ts";

const environment = descriptorOf("schedule-test", "Schedule test");

const layerCore = McpToolkitSupport.makeMcpTestBaseLayer({
  prefix: "combraton-mcp-schedules-test-",
  name: "mcp-schedules-test",
  environmentDescriptor: environment,
});

const client: McpInvocationScope = {
  environmentId: EnvironmentId.make("schedule-test"),
  requestNamespace: "client",
  thread: undefined,
  client: { sessionId: "client", label: "Test", access: "full-access" },
  capabilities: new Set(["orchestration"]),
  issuedAt: 1,
};

const fixture = Effect.gen(function* () {
  const schedules = yield* Schedules.ScheduledTaskService;
  const { task } = yield* schedules.upsert({
    title: "Scheduled review",
    prompt: "Review",
    projectId: ProjectId.make("project"),
    schedule: { type: "interval", everyMs: 60_000 },
    enabled: true,
    workspaceStrategy: { type: "root" },
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "test" },
    runtimeMode: "full-access",
    interactionMode: "default",
  });
  return { schedules, id: task.id };
});

it.effect("an agent cannot put its own words into a schedule that a person made", () =>
  Effect.gen(function* () {
    const { schedules, id } = yield* fixture;
    const update = (input: { readonly prompt?: string; readonly enabled?: boolean }) =>
      Mcp.OrchestratorMcpService.pipe(
        Effect.flatMap((mcp) => mcp.updateScheduledTask(client, { scheduledTaskId: id, ...input })),
        Effect.provide(Mcp.layer),
        Effect.result,
      );
    expect(yield* update({ prompt: "Push it", enabled: false })).toMatchObject({
      _tag: "Failure",
      failure: { code: "invalid_request" },
    });
    expect((yield* schedules.list()).tasks).toMatchObject([{ prompt: "Review", enabled: true }]);
    // The same text is no change, and all that is not the text stays as it was.
    expect((yield* update({ prompt: "Review", enabled: false }))._tag).toBe("Success");
    expect((yield* schedules.list()).tasks).toMatchObject([{ prompt: "Review", enabled: false }]);
  }).pipe(Effect.provide(layerCore)),
);

it.effect("an agent can change the text of a schedule that an agent made", () =>
  Effect.gen(function* () {
    const { schedules, id } = yield* fixture;
    const [task] = (yield* schedules.list()).tasks;
    if (task === undefined) throw new Error("The fixture made one.");
    yield* schedules.delete({ id });
    const made = yield* schedules.upsert({
      title: "Its own",
      prompt: "Review",
      projectId: task.projectId,
      schedule: task.schedule,
      enabled: true,
      workspaceStrategy: { type: "root" },
      modelSelection: task.modelSelection,
      runtimeMode: "full-access",
      interactionMode: "default",
      createdBy: "agent",
      creationSource: "mcp",
    });
    yield* Mcp.OrchestratorMcpService.pipe(
      Effect.flatMap((mcp) =>
        mcp.updateScheduledTask(client, { scheduledTaskId: made.task.id, prompt: "Look again" }),
      ),
      Effect.provide(Mcp.layer),
    );
    expect((yield* schedules.list()).tasks).toMatchObject([{ prompt: "Look again" }]);
  }).pipe(Effect.provide(layerCore)),
);

it.effect("an MCP edit cannot recreate a concurrently deleted schedule", () =>
  Effect.gen(function* () {
    const { schedules, id } = yield* fixture;
    const editing = Schedules.ScheduledTaskService.of({
      ...schedules,
      list: () => schedules.list().pipe(Effect.tap(() => schedules.delete({ id }))),
    });
    const result = yield* Mcp.OrchestratorMcpService.pipe(
      Effect.flatMap((mcp) =>
        mcp.updateScheduledTask(client, { scheduledTaskId: id, enabled: false }),
      ),
      Effect.provide(Mcp.layer),
      Effect.provideService(Schedules.ScheduledTaskService, editing),
      Effect.result,
    );
    expect((yield* schedules.list()).tasks).toEqual([]);
    expect(result._tag).toBe("Failure");
  }).pipe(Effect.provide(layerCore)),
);
