import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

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

/** The end of the output says what went wrong, so the start is what gets lost. */
const MOST_OUTPUT = 20_000;

const keepEnd = (text: string) => (text.length <= MOST_OUTPUT ? text : text.slice(-MOST_OUTPUT));

/**
 * Runs the command of a check with the shell in a run's folder. It gets no input, so a question of
 * the command ends it. The check ends with the command: what it left running is stopped then, and
 * also when the effect is interrupted.
 */
export const runCommand = Effect.fn("runCommand")(
  function* (command: string, folder: string, env: Environment) {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const running = yield* spawner.spawn(
      ChildProcess.make(command, [], {
        cwd: folder,
        env,
        shell: true,
        stdin: "ignore",
        forceKillAfter: "3 seconds",
      }),
    );
    const output = yield* Ref.make("");
    const reading = yield* running.all.pipe(
      Stream.decodeText,
      Stream.runForEach((text) => Ref.update(output, (before) => keepEnd(before + text))),
      Effect.forkScoped,
    );
    const status = yield* running.exitStatus;
    // A program that it left running keeps the output open, so wait only a moment for the rest.
    yield* Fiber.join(reading).pipe(Effect.timeoutOption("2 seconds"));
    const said = yield* Ref.get(output);
    if (status._tag === "Exited") {
      return { exitCode: status.code, output: said } satisfies CommandEnd;
    }
    const why = `The command was ended by the signal ${status.signal}.`;
    return { exitCode: null, output: `${said}${why}` } satisfies CommandEnd;
  },
  Effect.scoped,
  Effect.catch((error) =>
    Effect.succeed<CommandEnd>({
      exitCode: null,
      output: `The command could not run. ${error.message}`,
    }),
  ),
);
