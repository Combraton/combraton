// Starts a made-up agent with the real start of Codex or of Gemini, for the tests of `agentWatcher.ts`.
import {
  CodexSettings,
  ProviderInstanceId,
  ProviderSessionId,
  ThreadId,
} from "@combraton-base/contracts";
import { ProviderEventLoggers } from "@combraton-base/provider-core/server/ProviderEventLoggers";
import { AgentScope, agentScopeCommand } from "@combraton-base/shared/AgentScope";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { openCodexAppServerClient } from "../orchestration-v2/Adapters/CodexAdapter.ts";
import * as PortScanner from "../preview/PortScanner.ts";
import * as ProcessLauncher from "../process/ProcessLauncher.ts";
import { makeAntigravityAcpRuntime } from "../provider/acp/AntigravityAcpSupport.ts";

const env = { PATH: "/usr/bin:/bin" };
const codexSettings = Schema.decodeSync(CodexSettings);

const startCodex = (program: string) =>
  openCodexAppServerClient({
    instanceId: ProviderInstanceId.make("codex"),
    threadId: ThreadId.make("thread"),
    providerSessionId: ProviderSessionId.make("session"),
    runtimePolicy: { runtimeMode: "full-access", interactionMode: "default", cwd: null },
    settings: codexSettings({ binaryPath: program }),
    environment: env,
  });

const startGemini = Effect.fnUntraced(function* (program: string, folder: string) {
  const childProcessSpawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const spawn = { command: program, args: ["acp"], cwd: folder, env };
  return yield* makeAntigravityAcpRuntime({ childProcessSpawner, cwd: folder, spawn });
});

/** The agents that have no watcher of their own from upstream. */
export type Watched = "codex" | "gemini";

/** The agent, started as the app does. It is stopped with the scope. Codex gets no folder of its own. */
export const startAgent = Effect.fnUntraced(function* (
  agent: Watched,
  program: string,
  folder: string,
) {
  if (agent === "codex") yield* startCodex(program);
  else yield* startGemini(program, folder);
});

/** All that the starts need, as when the helper of `ProcessLauncher.ts` did not start on Linux. */
export const layerWithoutHelper = Layer.mergeAll(
  PortScanner.layerTest,
  NodeCrypto.layer,
  Layer.succeed(ProviderEventLoggers, { native: undefined, canonical: undefined }),
).pipe(Layer.provideMerge(NodeServices.layer));

/** The same, with the program starter of the real server. */
export const layerStarts = ProcessLauncher.layerServer.pipe(Layer.provideMerge(layerWithoutHelper));

/** Wraps an agent as on Linux, with this program in the place of `systemd-run`. */
export const layerWrapped = (systemdRun: string) =>
  Layer.succeed(AgentScope, {
    ...AgentScope.defaultValue(),
    wrap: Effect.fnUntraced(function* ({ command, args }) {
      const scope = { systemdRun, slice: "a.slice", unit: "a.scope", runtimeDir: "/", options: [] };
      return yield* Effect.succeed(agentScopeCommand({ command, args, scope }));
    }),
  });
