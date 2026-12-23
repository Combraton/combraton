import type {
  ProviderDriverKind,
  ProviderInstanceEnvironment,
  ResolvedProviderInstanceEnvironment,
} from "@combraton-base/contracts";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import { isInT3DataFolder, t3DataFolderRefusal } from "@combraton-base/shared/t3DataFolder";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";

import { HOME_VARIABLES, variableKeyOn } from "../policy/managedProviders.ts";

const written = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/**
 * Why an agent must not be used: its home folder is in T3 Code's folder. Nothing when it is not.
 * The home is what its settings say, or without a home setting the agent's home variable.
 */
export const t3AgentHomeRefusal = Effect.fn("combraton.t3AgentHomeRefusal")(function* (instance: {
  readonly driver: ProviderDriverKind;
  readonly config?: unknown;
  readonly environment?: ProviderInstanceEnvironment | undefined;
}) {
  const names = HOME_VARIABLES.get(instance.driver);
  if (names === undefined) return undefined;
  const config: Readonly<Record<PropertyKey, unknown>> = Predicate.isObject(instance.config)
    ? instance.config
    : {};
  const homes: Array<{ readonly path: string; readonly variable?: string }> = names.fields.map(
    (field) => ({ path: written(config[field]) }),
  );
  if (written(config["homePath"]) === "") {
    const key = variableKeyOn(yield* HostProcess.Platform);
    const wanted = key(names.variable);
    const own = instance.environment?.findLast((entry) => key(entry.name) === wanted)?.value;
    const server = Object.entries(yield* HostProcess.Environment).find(
      ([name]) => key(name) === wanted,
    )?.[1];
    const path = written(own === undefined ? server : own);
    homes.push({ path, variable: names.variable });
  }
  const home = yield* HostProcess.HomeDirectory;
  const theirs = homes.find(({ path }) => path !== "" && isInT3DataFolder(path, home));
  return theirs === undefined ? undefined : t3DataFolderRefusal(theirs.path, theirs.variable);
});

/**
 * `environment` without an agent home variable that leads into T3 Code's folder. For what runs
 * without an instance's home: every program the server starts, and reading a settings file.
 */
export const withoutT3AgentHomes = Effect.fn("combraton.withoutT3AgentHomes")(function* (
  environment: NodeJS.ProcessEnv,
) {
  const home = yield* HostProcess.HomeDirectory;
  const key = variableKeyOn(yield* HostProcess.Platform);
  const homeVariables = new Set([...HOME_VARIABLES.values()].map((names) => key(names.variable)));
  const kept = { ...environment };
  for (const [name, value] of Object.entries(environment)) {
    const path = written(value);
    if (homeVariables.has(key(name)) && path !== "" && isInT3DataFolder(path, home)) {
      // Left as a name without a value: a spawn that adds the server's variables then drops it too.
      kept[name] = undefined;
    }
  }
  return kept;
});

/** An instance's own variables, without an agent home that leads into T3 Code's folder. */
export const withoutT3AgentHomeVariables = (variables: ResolvedProviderInstanceEnvironment) =>
  Effect.filter(variables, ({ name, value }) =>
    Effect.map(withoutT3AgentHomes({ [name]: value }), (kept) => kept[name] === value),
  );

/**
 * `effect` with no agent home in T3 Code's folder among the server's variables. For a driver: the
 * Claude and Muse libraries start their programs past the spawner, which would take it out.
 */
export const withoutT3AgentHomesFromServer = Effect.fn("combraton.withoutT3AgentHomesFromServer")(
  function* <A, E, R>(effect: Effect.Effect<A, E, R>) {
    const environment = yield* withoutT3AgentHomes(yield* HostProcess.Environment);
    return yield* Effect.provideService(effect, HostProcess.Environment, environment);
  },
);
