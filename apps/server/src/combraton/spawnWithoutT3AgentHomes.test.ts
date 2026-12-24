import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as ProcessLauncher from "../process/ProcessLauncher.ts";
import * as SpawnWorker from "../process/SpawnWorker.ts";

const HOME = "/home/someone";
const PRINT = `process.stdout.write([process.env.CODEX_HOME, process.env.CLAUDE_CONFIG_DIR, process.env.OWN].join("|"))`;
/** Passes on what came before it in the pipe, then prints its own variables. */
const PASS_ON = `process.stdin.pipe(process.stdout, { end: false }); process.stdin.on("end", () => { process.stdout.write(";"); ${PRINT} })`;

// The server's spawner, put together as `server.ts` does it.
const layerServerSpawner = ProcessLauncher.layerServer.pipe(
  Layer.provide(SpawnWorker.layerServer),
  Layer.provide(NodeServices.layer),
);

/** The server's own variables for the length of a test: what a program takes over from it. */
const serverHolds = (variables: Readonly<Record<string, string>>) =>
  Effect.acquireRelease(
    Effect.map(HostProcess.Environment, (environment) => {
      const before = Object.keys(variables).map((name) => [name, environment[name]] as const);
      Object.assign(environment, variables);
      return { environment, before };
    }),
    ({ environment, before }) =>
      Effect.sync(() => {
        for (const [name, value] of before) {
          if (value === undefined) delete environment[name];
          else environment[name] = value;
        }
      }),
  );

/** What a program started with `options` finds in its variables. */
const programGets = Effect.fnUntraced(function* (options: ChildProcess.CommandOptions) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const node = yield* HostProcess.ExecutablePath;
  return yield* spawner.string(ChildProcess.make(node, ["-e", PRINT], options));
});

describe("the server's spawner", () => {
  // Linux launches through a helper process, which is a second way out of the server.
  it.effect.each(["darwin", "linux"] as const)(
    "starts no program with an agent home in T3 Code's folder, on %s",
    (platform) =>
      Effect.gen(function* () {
        yield* serverHolds({
          CODEX_HOME: `${HOME}/.t3/codex`,
          CLAUDE_CONFIG_DIR: `${HOME}/claude`,
          OWN: "server",
        });
        const got = yield* Effect.gen(function* () {
          const node = yield* HostProcess.ExecutablePath;
          const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
          const theirs = "~/.t3/agent";
          return {
            noEnv: yield* programGets({}),
            envAlone: yield* programGets({
              env: { CODEX_HOME: theirs, CLAUDE_CONFIG_DIR: theirs, OWN: "own" },
            }),
            envAdded: yield* programGets({
              env: { CLAUDE_CONFIG_DIR: Redacted.make(theirs) },
              extendEnv: true,
            }),
            goodHomeAdded: yield* programGets({
              env: { CODEX_HOME: `${HOME}/codex` },
              extendEnv: true,
            }),
            piped: yield* spawner.string(
              ChildProcess.make(node, ["-e", PRINT]).pipe(
                ChildProcess.pipeTo(
                  ChildProcess.make(node, ["-e", PASS_ON], {
                    env: { CLAUDE_CONFIG_DIR: theirs },
                    extendEnv: true,
                  }),
                ),
              ),
            ),
          };
        }).pipe(Effect.provide(layerServerSpawner));

        assert.deepStrictEqual(got, {
          noEnv: `|${HOME}/claude|server`,
          envAlone: "||own",
          envAdded: "||server",
          goodHomeAdded: `${HOME}/codex|${HOME}/claude|server`,
          piped: `|${HOME}/claude|server;||server`,
        });
      }).pipe(
        Effect.scoped,
        Effect.provideService(HostProcess.Platform, platform),
        Effect.provideService(HostProcess.HomeDirectory, HOME),
      ),
  );
});
