// How our MiniMax's Claude Code gets its key and the settings that no project can change: in a
// file that only this user can read. In the variables or the command line, `ps` would show them.
import {
  type ClaudeSettings,
  instanceOfAgent,
  ProviderDriverKind,
} from "@combraton-base/contracts";
import { ProviderDriverError } from "@combraton-base/provider-core/server/errors";
import { parseCliArgs } from "@combraton-base/shared/cliArgs";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- a plain function on a path, no file is touched.
import * as NodePath from "node:path";

import {
  ClaudeAgentSdkQueryRunner,
  ClaudeAgentSdkQueryRunnerError,
} from "../orchestration-v2/Adapters/ClaudeAdapterSupport.ts";
import { claudeLaunchArgParseOptions } from "../provider/Drivers/ClaudeSkills.ts";
import { onlyToMiniMax, type PinnedSettings, type SetUpClaude } from "./agentsMiniMaxWay.ts";

// The files that this server wrote. No agent of a person can be taken for one of them.
const written = new Map<string, PinnedSettings>();

// The folders that this server made for them. Every other one is from a server that was killed.
const made = new Set<string>();

type Launched = Pick<ClaudeSettings, "launchArgs">;

const settingsFileOf = ({ launchArgs }: Launched) =>
  parseCliArgs(launchArgs, claudeLaunchArgParseOptions).flags["settings"] ?? "";

/**
 * The settings our MiniMax must start with, whole, or nothing for every other agent.
 * Whoever starts Claude Code gives it a file with these in it, and never a part of them.
 */
export const pinnedSettings = (config: Launched): PinnedSettings | undefined =>
  written.get(settingsFileOf(config));

/** A text from outside without the key of MiniMax, should somebody have repeated it there. */
export const withoutMiniMaxKey = (text: string): string =>
  [...written.values()].reduce((left, { env }) => {
    const key = env["ANTHROPIC_AUTH_TOKEN"];
    return key ? left.replaceAll(key, "[REDACTED]") : left;
  }, text);

/** Where such a file must be made, so that nothing stays when the server is killed. */
export const placeOfSettings = (config: Launched): { readonly directory?: string } => {
  const file = settingsFileOf(config);
  return written.has(file) ? { directory: NodePath.dirname(file) } : {};
};

/**
 * Writes the settings into a private file in `folder` until the scope closes, names it in the
 * launch arguments, and clears away what a server that was killed left there.
 */
export const keepPrivate = Effect.fn("keepPrivate")(function* (
  settings: PinnedSettings,
  config: ClaudeSettings,
  folder: string,
) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* files.makeDirectory(folder, { recursive: true });
  for (const name of yield* files.readDirectory(folder)) {
    const old = path.join(folder, name);
    if (name.startsWith("start-") && !made.has(old)) yield* files.remove(old, { recursive: true });
  }
  const directory = yield* files.makeTempDirectoryScoped({ directory: folder, prefix: "start-" });
  made.add(directory);
  const write = (name: string, content: object) => {
    const file = path.join(directory, name);
    return files
      .writeFileString(file, JSON.stringify(content), { mode: 0o600 })
      .pipe(Effect.as(file));
  };
  const file = yield* write("settings.json", settings);
  yield* Effect.acquireRelease(
    Effect.sync(() => written.set(file, settings)),
    () => Effect.sync(() => written.delete(file)),
  );
  const quoted = `"${file.replace(/["\\$`]/g, String.raw`\$&`)}"`;
  return {
    config: { ...config, launchArgs: `${config.launchArgs} --settings ${quoted}`.trim() },
    inChats: startChats(settings, write, (chat) => files.remove(chat).pipe(Effect.ignore)),
  };
});

let chats = 0;

/**
 * Gives each chat its own private file, as the app adds settings of its own to the pinned ones.
 * With `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` Claude Code also starts in its mode "default", which asks
 * the person about nearly every command. So each chat gets the mode the app chose once more.
 */
const startChats = <E>(
  pinned: PinnedSettings,
  write: (name: string, content: object) => Effect.Effect<string, E>,
  remove: (file: string) => Effect.Effect<void>,
) =>
  Effect.updateService(ClaudeAgentSdkQueryRunner, (runner) =>
    ClaudeAgentSdkQueryRunner.of({
      ...runner,
      open: Effect.fnUntraced(function* (input) {
        const { settings: chosen, permissionMode } = input.options;
        const own = typeof chosen === "object" ? chosen : {};
        const whole = { ...own, ...pinned, env: { ...own.env, ...pinned.env } };
        const settings = yield* write(`chat-${(chats += 1)}.json`, whole).pipe(
          Effect.mapError((cause) => new ClaudeAgentSdkQueryRunnerError({ method: "open", cause })),
        );
        const options = { ...input.options, settings };
        const chat = yield* runner
          .open({ ...input, options })
          .pipe(Effect.onError(() => remove(settings)));
        // A program that does not run says so in the chat. Any other one goes on asking.
        yield* chat
          .setPermissionMode(permissionMode)
          .pipe(Effect.timeout("30 seconds"), Effect.ignore);
        return { ...chat, close: chat.close.pipe(Effect.ensuring(remove(settings))) };
      }),
    }),
  );

/**
 * What the driver of Claude Code starts our MiniMax with, or nothing for every other agent.
 * One that is switched off gets no key. `stateDir` is the folder with the data of the server.
 */
export const startOfMiniMax = Effect.fn("startOfMiniMax")(function* (
  own: SetUpClaude & { readonly enabled: boolean },
  ofTheServer: NodeJS.ProcessEnv,
  stateDir: string,
) {
  const found = onlyToMiniMax(own, ofTheServer);
  if (found === undefined) return undefined;
  const { env } = found.settings;
  const settings = own.enabled
    ? found.settings
    : { ...found.settings, env: { ...env, ANTHROPIC_AUTH_TOKEN: "" } };
  const folder = (yield* Path.Path).join(stateDir, "minimax");
  const kept = yield* keepPrivate(settings, own.config, folder).pipe(
    Effect.mapError(
      (cause) =>
        new ProviderDriverError({
          driver: ProviderDriverKind.make("claudeAgent"),
          instanceId: instanceOfAgent.minimax,
          detail: "The private file for the MiniMax key could not be written.",
          cause,
        }),
    ),
  );
  return { ...kept, environment: found.environment };
});
