import { CombratonRpcGroup } from "@combraton-base/contracts";
import { CombratonServer, type Handlers } from "@combraton/server";
import * as Effect from "effect/Effect";

type HandlersOnTheWire = {
  readonly [Name in keyof Handlers as `combraton.${Name}`]: Handlers[Name];
};

const handlersOnTheWire = Effect.map(
  CombratonServer,
  (handlers) =>
    // The same functions with the prefix of the wire. `Object.entries` forgets which is which.
    Object.fromEntries(
      Object.entries(handlers).map(([name, handler]) => [`combraton.${name}`, handler]),
    ) as unknown as HandlersOnTheWire,
);

/** Hands the calls that arrive on the app's socket to our own server package. */
export const layerCombratonRpc = CombratonRpcGroup.toLayer(handlersOnTheWire);
