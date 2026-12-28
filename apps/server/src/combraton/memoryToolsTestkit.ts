// The two memory tools as an agent calls them, on a real memory with a real folder.
import {
  EnvironmentId,
  type OrchestrationV2ThreadShell,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  ThreadId,
} from "@combraton-base/contracts";
import { layer as layerMemory, ProjectMemory } from "@combraton/memory";
import { type ChatPlace, ChatSteps } from "@combraton/server";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as McpToolkitSupport from "../../testkit/McpToolkitSupport.ts";
import * as McpInvocationContext from "../mcp/McpInvocationContext.ts";
import * as McpToolAccess from "../mcp/McpToolAccess.ts";
import { liveThreadShell } from "../mcp/McpToolAccess.testkit.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ManagedProjectFolders from "../project/ManagedProjectFolders.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import { layerFromPath } from "./database.ts";
import { layerMemoryTools, MemoryToolkit } from "./memoryTools.ts";

/** The name of a chat says its project and the agent that works in it. */
export const inChat = (project: string, instanceId: string) =>
  ThreadId.make(`${project}/${instanceId}`);
/** A chat that Combraton itself began, for a drawing or a step. */
export const ownChat = (project: string, instanceId: string) =>
  ThreadId.make(`drawing:${inChat(project, instanceId)}`);
/** The copy of such a chat, in which a second path goes on. */
export const copiedChat = (project: string, instanceId: string) =>
  ThreadId.make(`drawing-copy:${inChat(project, instanceId)}`);
const agentIn = (chat: ThreadId) => ProviderInstanceId.make(chat.split("/")[1] ?? "");
/** The chat that calls when a test names no other one. */
export const codex = inChat("project-1", "codex");

/** Calls from this chat, as its agent does. */
const callFrom = (threadId: ThreadId) => ({
  environmentId: EnvironmentId.make("environment-1"),
  requestNamespace: "session-1",
  thread: {
    threadId,
    providerSessionId: "session-1",
    providerInstanceId: agentIn(threadId),
  },
  client: undefined,
  capabilities: new Set<McpInvocationContext.McpCapability>(),
  issuedAt: 1,
});

const shellOf = (id: ThreadId): OrchestrationV2ThreadShell | null =>
  id.startsWith("gone")
    ? null
    : {
        ...liveThreadShell(id),
        projectId: ProjectId.make(id.replace(/^drawing(-copy)?:/, "").split("/")[0] ?? ""),
        providerInstanceId: agentIn(id),
      };

/** Combraton asks first in each chat. Only what a test needs to know is in a message. */
const messagesIn = (id: ThreadId, withPerson: ReadonlySet<string>) => [
  { createdBy: "system", creationSource: "server" },
  ...(withPerson.has(id) ? [{ createdBy: "user", creationSource: "web" }] : []),
];

/** Every chat is in the project of its name. In these the person wrote something. */
const layerThreads = (withPerson: ReadonlySet<string>) =>
  Layer.effect(
    ThreadManagement.ThreadManagementService,
    Effect.map(ThreadManagement.ThreadManagementService, (real) =>
      ThreadManagement.ThreadManagementService.of({
        ...real,
        getThreadShell: flow(shellOf, Effect.succeed),
        getThreadRecords: flow(
          (id: ThreadId) => ({ messages: messagesIn(id, withPerson) }) as never,
          Effect.succeed,
        ),
      }),
    ),
  );

/** Every project has the same folder. */
const layerProjects = (folder: string) => {
  const projectOf = (id: ProjectId) => ({
    id,
    title: "A project",
    workspaceRoot: folder,
    defaultModelSelection: null,
    scripts: [],
    createdAt: "2026-12-24T10:00:00.000Z",
    updatedAt: "2026-12-24T10:00:00.000Z",
    deletedAt: null,
  });
  return Layer.effect(
    ProjectService.ProjectService,
    Effect.map(ProjectService.ProjectService, (real) =>
      ProjectService.ProjectService.of({ ...real, getById: flow(projectOf, Effect.succeedSome) }),
    ),
  );
};

const layerFolders = Layer.effect(
  ManagedProjectFolders.ManagedProjectFolders,
  Effect.map(ManagedProjectFolders.ManagedProjectFolders, (real) =>
    ManagedProjectFolders.ManagedProjectFolders.of({
      ...real,
      isScratchProject: flow((id: ProjectId) => id === "scratch", Effect.succeed),
    }),
  ),
);

// Only these two fields are read. The whole record has many more.
const secondClaude = {
  instanceId: ProviderInstanceId.make("claude-at-work"),
  driver: ProviderDriverKind.make("claudeAgent"),
} as ServerProvider;
const layerProviders = Layer.effect(
  ProviderRegistry.ProviderRegistry,
  Effect.map(ProviderRegistry.ProviderRegistry, (real) =>
    ProviderRegistry.ProviderRegistry.of({ ...real, getProviders: Effect.succeed([secondClaude]) }),
  ),
);

/** The app around the tools. */
const layerApp = (folder: string, withPerson: ReadonlySet<string>) =>
  Layer.mergeAll(
    layerThreads(withPerson),
    layerProjects(folder),
    layerFolders,
    layerProviders,
  ).pipe(Layer.provideMerge(McpToolkitSupport.makeMcpTestBaseLayer({ name: "memory-tools" })));

const nowhere: ChatPlace = {
  step: null,
  otherPaths: [],
  unsureSteps: [],
  settledRuns: [],
  wordsNow: () => Effect.succeed(new Map()),
};

interface Around {
  /** Puts another function into the memory, to make it fail. */
  readonly change?: (memory: ProjectMemory["Service"]) => ProjectMemory["Service"];
  /** Where chats are, for those that are in the step of a run. */
  readonly places?: ReadonlyMap<string, ChatPlace>;
  /** The chats in which the person wrote something. */
  readonly withPerson?: ReadonlySet<string>;
}

/** The tools, and the memory they work on. */
export const makeTools = Effect.fnUntraced(function* ({
  change = (memory) => memory,
  places = new Map(),
  withPerson = new Set(),
}: Around = {}) {
  const fs = yield* FileSystem.FileSystem;
  const folder = yield* fs.makeTempDirectoryScoped({ prefix: "a project é " });
  const layerKept = Layer.effect(ProjectMemory, Effect.map(ProjectMemory, change)).pipe(
    Layer.provide(layerMemory),
    Layer.provide(layerFromPath(`${folder}/memory.sqlite`)),
    Layer.provide(NodeServices.layer),
  );
  const find = ({ chatId }: { readonly chatId: string }) => places.get(chatId) ?? nowhere;
  const context = yield* Layer.build(
    McpToolAccess.HandlersLayer.layer(layerMemoryTools).pipe(
      Layer.provideMerge(layerKept),
      Layer.provideMerge(Layer.succeed(ChatSteps, { placeOf: flow(find, Effect.succeed) })),
      Layer.provideMerge(layerApp(folder, withPerson)),
    ),
  );
  const toolkit = yield* MemoryToolkit.pipe(Effect.provideContext(context));
  const call = <Name extends "memory_ask" | "memory_note">(
    name: Name,
    params: Parameters<typeof toolkit.handle<Name>>[1],
    chat = codex,
  ) =>
    toolkit.handle(name, params).pipe(
      Stream.unwrap,
      Stream.runCollect,
      Effect.map((chunk) => chunk.at(-1)?.result),
      Effect.provideService(McpInvocationContext.McpInvocationContext, callFrom(chat)),
      Effect.provideContext(context),
    );
  const memory = yield* ProjectMemory.pipe(Effect.provideContext(context));
  return { folder, call, memory, project: { id: "project-1", folder } };
});
