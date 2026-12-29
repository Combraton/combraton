import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import type { PlatformError } from "effect/PlatformError";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { asOneLine, COULD_NOT_RUN } from "./one-line.ts";

type Environment = Readonly<Record<string, string | undefined>>;

/** The environment that the person's commands get. The app takes out what belongs only to itself. */
export class CommandEnvironment extends Context.Service<
  CommandEnvironment,
  /** Read at each check, because the app looks for new programs of the person while it runs. */
  { readonly current: Effect.Effect<Environment> }
>()("@combraton/runner/run-check/CommandEnvironment") {}

/** How a command ended. `exitCode` is `null` when it could not start or a signal ended it. */
export interface CommandEnd {
  readonly exitCode: number | null;
  readonly output: string;
}

/** So many letters of an output are kept. Its end says what went wrong, so its start gets lost. */
export const MOST_OUTPUT = 20_000;

/** The part of an output that is saved. */
export const keepEnd = (text: string) =>
  text.length <= MOST_OUTPUT ? text : text.slice(-MOST_OUTPUT);

/**
 * Waits in the group of the command until the app closes its end of a pipe, which also happens when
 * the app is killed. Then it stops the whole group: politely, and a second later for good.
 */
const WATCHER = 'read -r line; trap "" TERM; kill -TERM 0; /bin/sleep 1; kill -KILL 0';

/**
 * Starts the watcher, then becomes the shell of the command. The watcher is no child of that shell,
 * so `wait` does not see it, and nothing of the command gets the pipe.
 */
const WATCHED = `(/bin/sh -c '${WATCHER}' <&3 >/dev/null 2>&1 &)
exec 3<&-
exec /bin/sh -c "$1"`;

/** The command in a shell that ends with the app. On Windows it can outlive an app that is killed. */
const inShell = (command: string, options: ChildProcess.CommandOptions, isWindows: boolean) =>
  isWindows
    ? ChildProcess.make(command, [], { ...options, shell: true })
    : ChildProcess.make("/bin/sh", ["-c", WATCHED, "/bin/sh", command], {
        ...options,
        additionalFds: { fd3: { type: "input" } },
      });

/**
 * The command inside `! (...)` with a line break before the last bracket, as the template "Fix a bug"
 * writes it to pass when the tests fail. `cmd.exe` does not know the sign. The line break stays, so that
 * the brackets inside are looked at too.
 */
const turnedRound = (command: string) => /^! \((.*\n)\)$/s.exec(command)?.[1];

/** Why nothing started. It names the command of the person, and not the shell text around it. */
const whyNot = (command: string, { message }: PlatformError) =>
  message.replace(/(ChildProcess\.spawn) .*/s, (_all, where: string) => `${where} (${command})`);

/**
 * Runs the command of a check with the shell in a run's folder. It gets no input, so a question of
 * the command ends it. The check ends with the command: what it left running is stopped then, and
 * also when the effect is interrupted. `print` hears each piece of its output as it comes.
 */
export const runCommand = Effect.fn("runCommand")(
  function* (
    command: string,
    folder: string,
    env: Environment,
    print: (piece: string) => Effect.Effect<void> = () => Effect.void,
  ) {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const options = { cwd: folder, env, stdin: "ignore", forceKillAfter: "3 seconds" } as const;
    const isWindows = yield* HostProcess.isWindows;
    const inner = isWindows ? turnedRound(command) : undefined;
    const read = isWindows ? asOneLine(inner ?? command) : { line: command };
    if ("whyNot" in read) return { exitCode: null, output: read.whyNot } satisfies CommandEnd;
    const running = yield* spawner.spawn(inShell(read.line, options, isWindows));
    const output = yield* Ref.make("");
    const reading = yield* running.all.pipe(
      Stream.decodeText,
      Stream.runForEach((text) =>
        Effect.andThen(
          Ref.update(output, (before) => keepEnd(before + text)),
          print(text),
        ),
      ),
      Effect.forkScoped,
    );
    const status = yield* running.exitStatus;
    // A program that it left running keeps the output open, so wait only a moment for the rest.
    yield* Fiber.join(reading).pipe(Effect.timeoutOption("2 seconds"));
    const said = yield* Ref.get(output);
    if (status._tag === "Exited") {
      const exitCode = inner === undefined ? status.code : Number(status.code === 0);
      return { exitCode, output: said } satisfies CommandEnd;
    }
    const why = `The command was ended by the signal ${status.signal}.`;
    return { exitCode: null, output: `${said}${why}` } satisfies CommandEnd;
  },
  Effect.scoped,
  (running, command) =>
    Effect.catch(running, (error) =>
      Effect.succeed<CommandEnd>({
        exitCode: null,
        output: `${COULD_NOT_RUN} ${whyNot(command, error)}`,
      }),
    ),
);
