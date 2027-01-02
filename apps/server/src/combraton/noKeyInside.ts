// A command that gives out a key does so for a person in a terminal of their own, and not for a program
// that the server itself started: a step of a run, the command of a check, or the terminal inside the app.
// oxlint-disable effecttsgo/node-builtin-import, combraton/no-global-process-runtime -- the parents are those of this real process, so no stand-in may answer
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

import { windowsPowerShellPath } from "@combraton-base/shared/windowsSystem";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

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

/** The number of the process that started this one, or `undefined` when nobody can say. */
type ParentOf = (pid: number) => number | undefined;

const ofWindows =
  'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId)" }';

/** Asks the system once for all processes. By its full path, so that no other program named `ps` answers. */
function listParents(): ParentOf {
  const [program, args] =
    process.platform === "win32"
      ? [
          windowsPowerShellPath(process.env),
          ["-NoProfile", "-NonInteractive", "-Command", ofWindows],
        ]
      : ["/bin/ps", ["-A", "-o", "pid=,ppid="]];
  const lines = NodeChildProcess.execFileSync(program, args, {
    encoding: "utf8",
    timeout: 20_000,
    maxBuffer: 16 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });
  const parents = new Map(
    [...lines.matchAll(/^\s*(\d+)\s+(\d+)\s*$/gm)].map(([, pid, parent]) => [
      Number(pid),
      Number(parent),
    ]),
  );
  return (pid) => parents.get(pid);
}

// A small Linux container often has no `ps`. The name of the program stands in brackets and can hold any sign.
const fromProc: ParentOf = (pid) => {
  try {
    const stat = NodeFS.readFileSync(`/proc/${pid}/stat`, "utf8");
    const parent = /^ \S (\d+) /.exec(stat.slice(stat.lastIndexOf(")") + 1))?.[1];
    return parent === undefined ? undefined : Number(parent);
  } catch {
    return undefined;
  }
};

const readParents = () => (process.platform === "linux" ? fromProc : listParents());

/** Every process above this one. Without its own parent in the list, the list says nothing. */
function parentsOfThis(parentOf: ParentOf): ReadonlySet<number> {
  if (parentOf(process.ppid) === undefined && process.ppid > 1) {
    throw new Error("The process that started this one is not in the list.");
  }
  const parents = new Set<number>();
  let pid: number | undefined = process.ppid;
  while (pid !== undefined && pid > 0 && !parents.has(pid)) {
    parents.add(pid);
    pid = parentOf(pid);
  }
  return parents;
}

/** Fails when the server with this number is one of the parents of this command, or nobody can say. */
export const refuseInside = Effect.fn("noKeyInside.refuseInside")(function* (
  server: number,
  read: () => ParentOf = readParents,
) {
  const parents = yield* Effect.try({
    try: () => parentsOfThis(read()),
    catch: () => new NoKeyInsideError({ why: "unknown" }),
  });
  if (parents.has(server)) return yield* new NoKeyInsideError({ why: "inside" });
});

/** The same for the server that wrote this file, if one runs. */
export const refuseInsideServerOf = Effect.fn("noKeyInside.refuseInsideServerOf")(function* (
  serverRuntimeStatePath: string,
) {
  const running = yield* readLiveServerRuntimeState(serverRuntimeStatePath);
  if (Option.isSome(running)) yield* refuseInside(running.value.pid);
});
