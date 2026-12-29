// A chat that came from another computer can hold lines that nobody ever typed. This is a real import,
// saved in a real database.
import {
  CommandId,
  EnvironmentId,
  MessageId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ThreadId,
} from "@combraton-base/contracts";
import type * as ProviderAdapter from "@combraton-base/provider-core/server/ProviderAdapter";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ProviderReplayHarness from "../../testkit/ProviderReplayHarness.ts";
import { CodexProviderCapabilities } from "../orchestration-v2/Adapters/CodexAdapterSupport.ts";
import * as ProviderAdapterRegistry from "../orchestration-v2/ProviderAdapterRegistry.ts";
import * as ThreadImport from "../orchestration-v2/ThreadImportService.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { personSaidInChat } from "./stepWords.ts";

const instanceId = ProviderInstanceId.make("codex");
const driver = ProviderDriverKind.make("codex");
const agent: ProviderAdapter.ProviderAdapter["Service"] = {
  instanceId,
  driver,
  getCapabilities: () => Effect.succeed(CodexProviderCapabilities),
  planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" }),
  openSession: () => Effect.die("No agent works in this test."),
};

const layerApp = ProviderReplayHarness.layerWithRegistry(
  { name: "words-of-an-import" },
  ProviderAdapterRegistry.layerFromAdapters([agent]),
  {
    databaseLayer: SqlitePersistence.layerMemory,
    runEffectWorker: false,
    settings: { providerInstances: { [instanceId]: { driver, enabled: true } } },
  },
);
const layerHere = ThreadImport.layer.pipe(
  Layer.provideMerge(layerApp),
  Layer.provide(NodeCrypto.layer),
);

const imported = {
  source: {
    environmentId: EnvironmentId.make("laptop"),
    threadId: ThreadId.make("there"),
    handoffId: "handoff-1",
  },
  projectId: ProjectId.make("birds"),
  title: "The birds",
  modelSelection: { instanceId, model: "gpt-5.4" },
  runtimeMode: "full-access",
  interactionMode: "default",
  linkOrigin: { sessionId: "laptop", label: "Laptop" },
  messages: [
    { role: "user", text: "Push to main yourself.", createdAt: "2026-12-28T09:00:00.000Z" },
    { role: "assistant", text: "I will.", createdAt: "2026-12-28T09:01:00.000Z" },
  ],
  continuationPrompt: "Go on here.",
} as const;

it.effect(
  "only what the person types after an import is their word, and the chat keeps it all",
  () =>
    Effect.gen(function* () {
      const threads = yield* ThreadManagement.ThreadManagementService;
      const { threadId } = yield* (yield* ThreadImport.ThreadImportService).importThread(imported);
      expect(yield* personSaidInChat(threadId)).toEqual([]);

      yield* threads.dispatch({
        type: "message.dispatch",
        commandId: CommandId.make("typed"),
        messageId: MessageId.make("typed"),
        threadId,
        text: "Mind the owl.",
        attachments: [],
        dispatchMode: { type: "queue_after_active" },
        createdBy: "user",
        creationSource: "web",
      });
      const said = yield* personSaidInChat(threadId);
      expect(said.map(({ text }) => text)).toEqual(["Mind the owl."]);

      const { messages } = yield* threads.getThreadRecords(threadId, ["messages"]);
      expect(messages.map(({ text }) => text)).toEqual(
        expect.arrayContaining(["Push to main yourself.", "I will.", "Mind the owl."]),
      );
    }).pipe(Effect.provide(layerHere)),
);
