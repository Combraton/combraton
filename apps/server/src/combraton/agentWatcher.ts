import * as HostProcess from "@combraton-base/shared/HostProcess";
import { SpawnExecutableResolution } from "@combraton-base/shared/shell";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { environmentOf } from "./spawnWithoutT3AgentHomes.ts";

/**
 * Starts a watcher and then becomes the agent, which keeps its process number. The watcher holds
 * the end of a pipe from the server. When the pipe closes and no line came, the server is gone,
 * and the watcher stops the whole group: politely, and five seconds later for good.
 */
// fd 4 gates the launch until the server has recorded the process it is about to become.
// The shell enters the cwd itself: as a native cwd, a mount that hangs chdir freezes the server.
// The watcher finds `sleep` in the system directories first: an inherited PATH entry on a hung
// mount would stall its lookup before the KILL, leaving a CLI that ignores TERM alive.
export const WATCHED_AGENT_SCRIPT = [
  "read -r _ <&4 || exit 1",
  "exec 4<&-",
  "{ trap '' TERM; PATH=/usr/bin:/bin${PATH:+:$PATH}; read -r _ <&3 && exit 0; kill -TERM 0; sleep 5; kill -KILL 0; } </dev/null >/dev/null 2>&1 &",
  'cd -P -- "$1" || exit 125',
  "shift",
  'exec "$@" 3<&-',
].join("\n");

// Only this line on fd 3 is ours. The rest of the script is what upstream wrote for Claude Code.
const line = Stream.make(new TextEncoder().encode("\n"));

/** The command with a watcher beside it, or nothing where it has to start as it is. */
const watched = Effect.fnUntraced(function* (command: ChildProcess.Command) {
  const platform = yield* HostProcess.Platform;
  if (platform === "win32" || command._tag !== "StandardCommand" || command.options.shell) {
    return undefined;
  }
  // The watcher stops its whole group, and without a group of its own that is the group of the server.
  if (command.options.detached === false) return undefined;
  const env = yield* environmentOf(command.options);
  const resolve = yield* SpawnExecutableResolution;
  const program = yield* Effect.promise(async () => resolve(command.command, platform, env));
  // Without the shell, the answer names the program that is missing.
  if (program === undefined) return undefined;
  // The spawner enters the folder, and says as ever when it is gone.
  const args = ["-c", WATCHED_AGENT_SCRIPT, "combraton-agent", ".", command.command];
  return ChildProcess.make("/bin/sh", [...args, ...command.args], {
    ...command.options,
    additionalFds: { fd3: { type: "input" }, fd4: { type: "input", stream: line } },
  });
});

/**
 * The spawner, but an agent that it starts also ends when the server is killed. On Linux the helper
 * of `ProcessLauncher.ts` does that too, unless it did not start or was killed as well. On Windows
 * nothing changes. A command that the agent started in a process group of its own is not stopped.
 */
export const endsWithServer = (spawner: ChildProcessSpawner.ChildProcessSpawner["Service"]) =>
  ChildProcessSpawner.make(
    Effect.fnUntraced(function* (command) {
      const withWatcher = yield* watched(command);
      if (withWatcher === undefined) return yield* spawner.spawn(command);
      const agent = yield* spawner.spawn(withWatcher);
      // The agent has ended, so the watcher goes at once. Otherwise each stop would wait for it.
      // Detached, because the agent is stopped after the fibers of its scope.
      yield* agent.exitStatus.pipe(
        Effect.andThen(Stream.run(line, agent.getInputFd(3))),
        Effect.ignore,
        Effect.forkDetach({ startImmediately: true }),
      );
      return agent;
    }),
  );
