import type { ProviderDriverKind, ProviderInstanceEnvironment } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { isInT3DataFolder, t3DataFolderRefusal } from "@t3tools/shared/t3DataFolder";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";

import { HOME_VARIABLES } from "../policy/managedProviders.ts";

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
  const homes = names.fields.map((field) => written(config[field]));
  if (written(config["homePath"]) === "") {
    const own = instance.environment?.findLast((entry) => entry.name === names.variable)?.value;
    const server = (yield* HostProcess.Environment)[names.variable];
    homes.push(written(own === undefined ? server : own));
  }
  const home = yield* HostProcess.HomeDirectory;
  const theirs = homes.find((path) => path !== "" && isInT3DataFolder(path, home));
  return theirs === undefined ? undefined : t3DataFolderRefusal(theirs);
});
