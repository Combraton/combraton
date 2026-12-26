import { CombratonRpcGroup } from "@combraton-base/contracts";
import { CombratonServer, type Handlers } from "@combraton/server";
import { Telegram } from "@combraton/telegram";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";

type AllHandlers = Handlers & Context.Service.Shape<typeof Telegram>;
type HandlersOnTheWire = {
  readonly [Name in keyof AllHandlers as `combraton.${Name}`]: AllHandlers[Name];
};

const handlersOnTheWire = Effect.map(
  Effect.all([CombratonServer, Telegram]),
  ([server, telegram]) =>
    // The same functions with the prefix of the wire. `Object.entries` forgets which is which.
    Object.fromEntries(
      Object.entries({ ...server, ...telegram }).map(([name, handler]) => [
        `combraton.${name}`,
        handler,
      ]),
    ) as unknown as HandlersOnTheWire,
);

/** Hands the calls that arrive on the app's socket to our own server package and to Telegram. */
export const layerCombratonRpc = CombratonRpcGroup.toLayer(handlersOnTheWire);
