import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { withoutT3AgentHomes } from "./t3AgentHome.ts";

/** `command`, and every command it pipes to, with no agent home that leads into T3 Code's folder. */
const cleaned = (command: ChildProcess.Command): Effect.Effect<ChildProcess.Command> =>
  command._tag === "StandardCommand"
    ? cleanedStandard(command)
    : Effect.zipWith(cleaned(command.left), cleaned(command.right), (left, right) =>
        ChildProcess.pipeTo(left, right, command.options),
      );

const cleanedStandard = Effect.fnUntraced(function* (command: ChildProcess.StandardCommand) {
  const { env, extendEnv } = command.options;
  const server = yield* HostProcess.Environment;
  // What the program would get, put together as Node's spawner does.
  const given = env === undefined ? server : extendEnv === true ? { ...server, ...env } : env;
  const written = Object.fromEntries(
    Object.entries(given).map(([name, value]) => [
      name,
      Redacted.isRedacted(value) ? Redacted.value(value) : value,
    ]),
  );
  const kept = yield* withoutT3AgentHomes(written);
  const dropped = Object.keys(written).filter(
    (name) => written[name] !== undefined && kept[name] === undefined,
  );
  if (dropped.length === 0) return command;
  return ChildProcess.make(command.command, command.args, {
    ...command.options,
    // A name without a value also takes away what the program would take over from the server.
    env: { ...env, ...Object.fromEntries(dropped.map((name) => [name, undefined])) },
    extendEnv: env === undefined || extendEnv === true,
  });
});

/**
 * The provided spawner, but no program it starts gets an agent home in T3 Code's folder. A
 * program the server starts on its own, such as a version check, would otherwise write there.
 */
export const layerSpawnWithoutT3AgentHomes = Layer.effect(
  ChildProcessSpawner.ChildProcessSpawner,
  Effect.map(ChildProcessSpawner.ChildProcessSpawner, (spawner) =>
    ChildProcessSpawner.make((command) => Effect.flatMap(cleaned(command), spawner.spawn)),
  ),
);
