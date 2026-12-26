// The sentence for a call that failed on its way, before the server could say one.
import {
  EnvironmentRpcUnavailableError,
  isLostTransportCause,
} from "@combraton-base/client-runtime/rpc";
import { type CallError, calls } from "@combraton/drawing/views";
import { asCallError, type AskName, connectionLost, outcomeUnknown } from "@combraton/web";
import * as Cause from "effect/Cause";
import * as Schema from "effect/Schema";

const isUnavailable = Schema.is(EnvironmentRpcUnavailableError);

/** Why a watching call has no news. */
export function problemOfWatch(cause: Cause.Cause<unknown>): CallError {
  const error = Cause.squash(cause);
  return isUnavailable(error) ? connectionLost() : asCallError(error);
}

/** Why a call has no answer. One that changes something may have done it before the line dropped. */
export function problemOfAsk(name: AskName, cause: Cause.Cause<unknown>): CallError {
  if (!isLostTransportCause(cause)) return problemOfWatch(cause);
  return calls[name].scope === "operate" ? outcomeUnknown() : connectionLost();
}
