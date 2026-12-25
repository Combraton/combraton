// Combraton's own calls, made from the list in `@combraton/drawing/views`, so none is named twice.
import { keyNames, ownKeys } from "@combraton/drawing/keys";
import { CallError, type CallName, calls } from "@combraton/drawing/views";
import * as Schema from "effect/Schema";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import type * as RpcSchema from "effect/rpc/RpcSchema";

import {
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
  EnvironmentAuthorizationError,
} from "./auth.ts";
import type { KeybindingRule } from "./keybindings.ts";

type Calls = typeof calls;
type NamesWith<Property> = {
  [Name in CallName]: Calls[Name] extends Property ? Name : never;
}[CallName];
type Method<Name extends CallName> = `combraton.${Name}`;

/** The name of one of our calls on the wire, such as "combraton.startRun". */
export type CombratonMethod = Method<CallName>;
/** Our calls that go on answering until the client stops them. */
export type CombratonWatchMethod = Method<NamesWith<{ readonly stream: true }>>;
type ReadMethod = Method<NamesWith<{ readonly scope: "read" }>>;
type OperateMethod = Method<NamesWith<{ readonly scope: "operate" }>>;

const CombratonRpcError = Schema.Union([CallError, EnvironmentAuthorizationError]);
type CombratonRpcError = typeof CombratonRpcError;

/** One of our calls as the RPC library sees it. A union, with one member for each name. */
export type CombratonRpc = {
  [Name in CallName]: Calls[Name]["stream"] extends true
    ? Rpc.Rpc<
        Method<Name>,
        Calls[Name]["input"],
        RpcSchema.Stream<Calls[Name]["answer"], CombratonRpcError>,
        typeof Schema.Never
      >
    : Rpc.Rpc<Method<Name>, Calls[Name]["input"], Calls[Name]["answer"], CombratonRpcError>;
}[CallName];

const callNames = Object.keys(calls) as ReadonlyArray<CallName>;
const methodOf = <Name extends CallName>(name: Name): Method<Name> => `combraton.${name}`;

const rpcs = callNames.map((name) =>
  Rpc.make(methodOf(name), {
    payload: calls[name].input,
    success: calls[name].answer,
    error: CombratonRpcError,
    stream: calls[name].stream,
  }),
);

// A loop cannot tell the compiler which name belongs to which schemas. `CombratonRpc` says it.
export const CombratonRpcGroup = RpcGroup.make(...(rpcs as unknown as ReadonlyArray<CombratonRpc>));

const everyMethod = <Name extends CombratonMethod, Value>(
  value: Value,
  isWanted: (name: CallName) => boolean,
) =>
  // The caller's `Name` must be the methods that `isWanted` keeps. The tests compare the two.
  Object.fromEntries(callNames.filter(isWanted).map((name) => [methodOf(name), value])) as Readonly<
    Record<Name, Value>
  >;

/** The right that our calls need which change nothing. */
export const COMBRATON_READ_SCOPES = everyMethod<ReadMethod, typeof AuthOrchestrationReadScope>(
  AuthOrchestrationReadScope,
  (name) => calls[name].scope === "read",
);

/** The right that our calls need which change or start something. */
export const COMBRATON_OPERATE_SCOPES = everyMethod<
  OperateMethod,
  typeof AuthOrchestrationOperateScope
>(AuthOrchestrationOperateScope, (name) => calls[name].scope === "operate");

/** The label of our calls in traces and measurements. */
export const COMBRATON_RPC_AGGREGATES = everyMethod<CombratonMethod, "combraton">(
  "combraton",
  () => true,
);

/** Our own keys as rules of the app's list of shortcuts. Each works only where its page is open. */
export const COMBRATON_KEYBINDINGS: ReadonlyArray<KeybindingRule> = keyNames.flatMap((command) =>
  ownKeys[command].keys.map((key) => ({ key, command, when: ownKeys[command].place })),
);
