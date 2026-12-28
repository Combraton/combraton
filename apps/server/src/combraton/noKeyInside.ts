// A command that gives out a key does so for a person in a terminal of their own, and not for a program
// that the server itself started: a step of a run, the command of a check, or the terminal inside the app.
import * as HostProcess from "@combraton-base/shared/HostProcess";
import { windowsPowerShellPath } from "@combraton-base/shared/windowsSystem";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import * as ProcessRunner from "../processRunner.ts";
import { readLiveServerRuntimeState } from "../serverRuntimeState.ts";

/** Why no key was given out, and what the person does instead. */
export class NoKeyInsideError extends Schema.TaggedError<NoKeyInsideError>()("NoKeyInsideError", {
  why: Schema.Literals(["inside", "unknown"]),
}) {
  override get message(): string {
    const why =
      this.why === "inside"
        ? "Combraton itself started this command, for an agent, for a check or in the terminal inside the app, so it gives out no key."
        : "This command could not find out which program started it, so it gives out no key.";
    return `${why} To connect a device, open Settings → Sharing & access in the app, or run this in a terminal outside of Combraton.`;
  }
}

/** The parent of each process, from lines of "number parent". */
const readParents = (lines: string): ReadonlyMap<number, number> =>
  new Map(
    [...lines.matchAll(/^\s*(\d+)\s+(\d+)\s*$/gm)].map(([, pid, parent]) => [
      Number(pid),
      Number(parent),
    ]),
  );

const ofWindows =
  'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId)" }';

// By their full path, so that a program named `ps` in a folder of the step does not answer instead.
const listed = Effect.gen(function* () {
  const isWindows = yield* HostProcess.isWindows;
  const runner = yield* ProcessRunner.ProcessRunner;
  const { code, stdout } = yield* runner.run({
    command: isWindows ? windowsPowerShellPath(yield* HostProcess.Environment) : "/bin/ps",
    args: isWindows
      ? ["-NoProfile", "-NonInteractive", "-Command", ofWindows]
      : ["-A", "-o", "pid=,ppid="],
    timeout: "20 seconds",
  });
  const parents = code === 0 ? readParents(stdout) : new Map<number, number>();
  return (pid: number) => Effect.succeed(parents.get(pid));
}).pipe(Effect.provide(ProcessRunner.layer));

// A small Linux container often has no `ps`. The name of the program stands in brackets and can hold any sign.
const fromProc = Effect.map(
  FileSystem.FileSystem,
  (fs) => (pid: number) =>
    fs.readFileString(`/proc/${pid}/stat`).pipe(
      Effect.map((stat) => Number(/^ \S (\d+) /.exec(stat.slice(stat.lastIndexOf(")") + 1))?.[1])),
      Effect.orElseSucceed(() => undefined),
    ),
);

/** Whether this process, or one that started it, was started by the process with this number. */
const isStartedBy = Effect.fnUntraced(function* (server: number) {
  const parentOf = yield* (yield* HostProcess.Platform) === "linux" ? fromProc : listed;
  let pid = process.ppid;
  // Without its own parent in the list, the list says nothing.
  if ((yield* parentOf(pid)) === undefined && pid > 1) return yield* noKeyUnknown;
  const seen = new Set<number>();
  while (pid > 0 && !seen.has(pid)) {
    if (pid === server) return true;
    seen.add(pid);
    pid = (yield* parentOf(pid)) ?? 0;
  }
  return false;
});
const noKeyUnknown = new NoKeyInsideError({ why: "unknown" });

/** Fails when the server with this number is one of the parents of this command. */
export const refuseInside = Effect.fn("noKeyInside.refuseInside")(function* (server: number) {
  const isInside = yield* isStartedBy(server).pipe(Effect.mapError(() => noKeyUnknown));
  if (isInside) return yield* new NoKeyInsideError({ why: "inside" });
});

/** The same for the server that wrote this file, if one runs. */
export const refuseInsideServerOf = Effect.fn("noKeyInside.refuseInsideServerOf")(function* (
  serverRuntimeStatePath: string,
) {
  const running = yield* readLiveServerRuntimeState(serverRuntimeStatePath);
  if (Option.isSome(running)) yield* refuseInside(running.value.pid);
});
