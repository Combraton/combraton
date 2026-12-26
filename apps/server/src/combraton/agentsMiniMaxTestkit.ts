// oxlint-disable effecttsgo/node-builtin-import -- the outside of a real program: its folder and its variables.
// Our MiniMax in a made-up project, with the real `claude` of this computer and an empty home folder.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  ClaudeSettings,
  miniMaxInstance,
  ProviderSessionId,
  ThreadId,
} from "@combraton-base/contracts";
import * as Loggers from "@combraton-base/provider-core/server/ProviderEventLoggers";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { layerQueryRunner } from "../orchestration-v2/Adapters/ClaudeAdapter.ts";
import {
  ClaudeAgentSdkQueryRunner,
  readClaudeLaunchArgSettings,
} from "../orchestration-v2/Adapters/ClaudeAdapterSupport.ts";
import * as PortScanner from "../preview/PortScanner.ts";
import type { FakeMiniMax } from "./agentsFakeMiniMax.ts";
import { keepPrivate } from "./agentsMiniMaxStart.ts";
import { type OnlyToMiniMax, onlyToMiniMax, type SetUpClaude } from "./agentsMiniMaxWay.ts";

/** A made-up key. */
export const key = "made-up-minimax-key-77ab";

const programs = process.env.PATH ?? "";

/** Where the real `claude` is, when this computer has it. The one of cmux looks for the next one. */
export const claude = programs
  .split(NodePath.delimiter)
  .filter((folder) => !folder.split(NodePath.sep).includes("cmux-cli-shims"))
  .map((folder) => NodePath.join(folder, "claude"))
  .find((file) => NodeFS.existsSync(file));

/** Variables by their names. */
export type Variables = Readonly<Record<string, string>>;

const readSettings = Schema.decodeUnknownSync(ClaudeSettings);

/** MiniMax as the settings hold it after a person added it. */
export const ownMiniMax = (): SetUpClaude => {
  const { environment = [], config } = miniMaxInstance(key, "");
  return {
    instanceId: "minimax",
    environment: environment.map((one) => ({ ...one, value: String(one.value) })),
    config: readSettings(config),
  };
};

/** A project of a person, with these files, and what else is on the computer. */
export interface Project {
  readonly miniMax: FakeMiniMax;
  readonly files: Readonly<Record<string, object>>;
  readonly ofTheServer?: Variables;
  /** Takes the place of MiniMax's address. */
  readonly address?: string;
  /** What a program does, in the shell, that is started in place of the real `claude`. */
  readonly standIn?: string;
}

const textOf = (content: unknown) => JSON.stringify(content);

// At this address, and without a second try: a test does not wait half a minute for a refusal.
const askingAt = (address: string, found: OnlyToMiniMax | undefined): OnlyToMiniMax =>
  JSON.parse(
    textOf(found)
      .replaceAll("https://api.minimax.io/anthropic", address)
      .replace('"CLAUDE_CODE_MAX_RETRIES":"6"', '"CLAUDE_CODE_MAX_RETRIES":"0"'),
  );

const makeFolders = ({ files, standIn = `exec "${claude}" "$@"` }: Project) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "minimax way é "));
      const [home, folder, bin] = ["home", "project", "bin"].map((name) => {
        NodeFS.mkdirSync(NodePath.join(root, name));
        return NodePath.join(root, name);
      }) as [string, string, string];
      NodeFS.mkdirSync(NodePath.join(folder, ".claude"));
      for (const [name, content] of Object.entries(files)) {
        NodeFS.writeFileSync(NodePath.join(folder, name), textOf(content));
      }
      const program = (name: string, text: string) =>
        NodeFS.writeFileSync(NodePath.join(bin, name), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
      // No Keychain: the program must not look into the one of this computer.
      program("security", "exit 44");
      // Every start of `claude`, and of the app for a small job, leaves its command line and its
      // variables behind.
      const starts = NodePath.join(root, "starts.txt");
      const noted = (name: string, then: string) =>
        program(name, `{ echo "pid $$"; printf '%s\\n' "$@"; env; } >> "${starts}"\n${then}`);
      noted("claude", standIn);
      noted("app", `exec "${process.execPath}" "$@"`);
      return { root, home, folder, bin, starts, app: NodePath.join(bin, "app") };
    }),
    ({ root }) =>
      Effect.sync(() => NodeFS.rmSync(root, { recursive: true, force: true, maxRetries: 20 })),
  );

/** Our MiniMax as the driver sets it up, for a project that is opened with it. */
export const openProject = Effect.fnUntraced(function* (project: Project) {
  const { miniMax, ofTheServer = {}, address = miniMax.address } = project;
  const { root, home, folder, bin, starts, app } = yield* makeFolders(project);
  const own = ownMiniMax();
  const found = askingAt(address, onlyToMiniMax(own, ofTheServer));
  const config = { ...own.config, homePath: "", binaryPath: NodePath.join(bin, "claude") };
  const kept = yield* keepPrivate(found.settings, config, NodePath.join(root, "data", "minimax"));
  const variables: Variables = {
    ...ofTheServer,
    ...Object.fromEntries(found.environment.map(({ name, value }) => [name, value])),
    HOME: home,
    PATH: `${bin}${NodePath.delimiter}${programs}`,
    CLAUDE_CONFIG_DIR: NodePath.join(home, "minimax"),
    CLAUDE_CODE_MAX_RETRIES: "0",
    DISABLE_AUTOUPDATER: "1",
    MY_OWN_VARIABLE: "still here",
  };
  const privateFolder = NodePath.join(root, "data");
  return { ...kept, variables, folder, privateFolder, starts, app };
});

const layerNoLogs = Layer.succeed(Loggers.ProviderEventLoggers, Loggers.NoOpProviderEventLoggers);

/** Everything that `openProject` and `chatIn` need. */
export const layerRealClaude = layerQueryRunner.pipe(
  Layer.provide([PortScanner.layerTest, layerNoLogs]),
  Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
);

/** The numbers of the chat that `chatIn` starts. */
export const chatIds = {
  sessionId: "11111111-1111-4111-8111-111111111111",
  threadId: ThreadId.make("minimax-way"),
  providerSessionId: ProviderSessionId.make("minimax-way"),
};

/** One chat in the mode "auto", as the app starts it, with a turn for each text. */
export const chatIn = Effect.fnUntraced(function* (project: Project, texts = ["Say hello."]) {
  const opened = yield* openProject(project);
  const { config, folder, variables, inChats } = opened;
  const asked: string[] = [];
  const settings = yield* readClaudeLaunchArgSettings({
    settings: config,
    cwd: folder,
    fileSystem: yield* FileSystem.FileSystem,
    path: yield* Path.Path,
  });
  const runner = yield* ClaudeAgentSdkQueryRunner.pipe(inChats);
  const chat = yield* runner.open({
    threadId: chatIds.threadId,
    providerSessionId: chatIds.providerSessionId,
    options: {
      sessionId: chatIds.sessionId,
      model: "MiniMax-M4[1m]",
      tools: { type: "preset", preset: "claude_code" },
      cwd: folder,
      pathToClaudeCodeExecutable: config.binaryPath,
      permissionMode: "auto",
      settingSources: ["project", "local"],
      settings: { ...settings, showThinkingSummaries: true },
      canUseTool: (tool) => {
        asked.push(tool);
        return Promise.resolve({ behavior: "deny", message: "No." });
      },
      env: variables,
    },
  });
  const [first = "", ...later] = texts;
  const say = (content: string) =>
    chat.offer({ type: "user", message: { role: "user", content }, parent_tool_use_id: null });
  yield* say(first);
  yield* chat.messages.pipe(
    Stream.filter((message) => message.type === "result"),
    Stream.take(texts.length),
    Stream.runForEach(() => {
      const next = later.shift();
      if (next === undefined) return Effect.void;
      // What the app sends when a person chooses another effort in the middle of a chat.
      const chosen = { effortLevel: "low", fastMode: null, ultracode: null } as const;
      return chat.applyFlagSettings(chosen).pipe(Effect.andThen(say(next)));
    }),
  );
  return { ...opened, asked, chat };
});
