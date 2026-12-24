import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

/** How a command ended. `exitCode` is `null` when it could not start. */
export interface CommandEnd {
  readonly exitCode: number | null;
  readonly output: string;
}

/** The end of the output says what went wrong, so the start is what gets lost. */
const MOST_OUTPUT = 20_000;

const keepEnd = (text: string) => (text.length <= MOST_OUTPUT ? text : text.slice(-MOST_OUTPUT));

/**
 * Runs the command of a check with the shell in a run's folder. It gets no input, so a question of
 * the command ends it. When the effect is interrupted, the command and what it started stop.
 */
export const runCommand = Effect.fn("runCommand")(
  function* (command: string, folder: string) {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const running = yield* spawner.spawn(
      ChildProcess.make(command, [], {
        cwd: folder,
        shell: true,
        stdin: "ignore",
        forceKillAfter: "3 seconds",
      }),
    );
    const output = yield* running.all.pipe(
      Stream.decodeText,
      Stream.runFold(
        () => "",
        (before, text) => keepEnd(before + text),
      ),
    );
    return { exitCode: Number(yield* running.exitCode), output } satisfies CommandEnd;
  },
  Effect.scoped,
  Effect.catch((error) =>
    Effect.succeed<CommandEnd>({
      exitCode: null,
      output: `The command could not run. ${error.message}`,
    }),
  ),
);
