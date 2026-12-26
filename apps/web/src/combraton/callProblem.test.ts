import { EnvironmentRpcUnavailableError } from "@combraton-base/client-runtime/rpc";
import { CallError } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import * as Cause from "effect/Cause";
import { RpcClientDefect, RpcClientError } from "effect/rpc/RpcClientError";

import { problemOfAsk, problemOfWatch } from "./callProblem";

const droppedSocket = Cause.fail(
  new RpcClientError({ reason: new RpcClientDefect({ message: "closed", cause: null }) }),
);
const notConnected = Cause.fail(
  new EnvironmentRpcUnavailableError({ environmentId: "laptop", message: "Not connected" }),
);

describe("what a failed call says", () => {
  it("tells the person to look first when the server may have done it already", () => {
    const { message, nextAction } = problemOfAsk("createWork", droppedSocket);
    expect(`${message} ${nextAction}`).toBe(
      "The connection was lost. Look in the list on the left before you try again.",
    );
    expect(problemOfAsk("startRun", Cause.interrupt()).message).toBe("The connection was lost.");
  });

  it("says that the connection is lost when nothing can have changed", () => {
    expect(problemOfAsk("listMemory", droppedSocket).message).toBe("The connection is lost.");
    expect(problemOfAsk("createWork", notConnected).message).toBe("The connection is lost.");
    expect(problemOfWatch(notConnected).message).toBe("The connection is lost.");
  });

  it("keeps the words of the server", () => {
    const error = new CallError({ reason: "notNow", message: "It runs.", nextAction: "Wait." });
    expect(problemOfAsk("startRun", Cause.fail(error))).toBe(error);
    expect(problemOfWatch(Cause.fail(error))).toBe(error);
  });
});
