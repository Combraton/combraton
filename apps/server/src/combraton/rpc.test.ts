// Our calls through the app's real socket, as the frames that a client sends and gets.
import {
  type AuthEnvironmentScope,
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
} from "@combraton-base/contracts";
import { calls } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { requiredScopeForRpcMethod } from "../auth/RpcAuthorization.ts";
import { connect } from "./projectTestSocket.ts";

/** Sends one frame, and gives the answer that ends the call. */
const send = Effect.fnUntraced(function* (
  scopes: ReadonlyArray<AuthEnvironmentScope>,
  frame: string,
) {
  const wire = yield* connect(scopes);
  yield* wire.send(frame);
  let answer = yield* wire.next;
  while (answer._tag !== "Exit") answer = yield* wire.next;
  return answer;
});

describe("our calls on the app's socket", () => {
  it.live("answer an error with a reason, a sentence and a next action", () =>
    Effect.gen(function* () {
      const answer = yield* send(
        [AuthOrchestrationReadScope],
        '{"_tag":"Request","id":"1","tag":"combraton.listTemplates","payload":{"projectId":"project-1"},"headers":[]}',
      );
      expect(answer).toEqual({
        _tag: "Exit",
        requestId: "1",
        exit: {
          _tag: "Failure",
          cause: [
            {
              _tag: "Fail",
              error: {
                _tag: "CallError",
                reason: "notBuiltYet",
                message: "This part of Combraton is not built yet.",
                nextAction: "Use a normal chat for now.",
              },
            },
          ],
        },
      });
    }).pipe(Effect.scoped),
  );

  it.live("refuse a session that may only read when it wants to start a run", () =>
    Effect.gen(function* () {
      const answer = yield* send(
        [AuthOrchestrationReadScope],
        '{"_tag":"Request","id":"1","tag":"combraton.startRun","payload":{"workId":"work-1"},"headers":[]}',
      );
      expect(answer).toMatchObject({
        exit: {
          _tag: "Failure",
          cause: [
            {
              error: {
                _tag: "EnvironmentAuthorizationError",
                message:
                  "The authenticated token is missing required scope: orchestration:operate.",
              },
            },
          ],
        },
      });
    }).pipe(Effect.scoped),
  );
});

it("asks for the right that the list gives each call", () => {
  for (const [name, { scope }] of Object.entries(calls)) {
    expect(requiredScopeForRpcMethod(`combraton.${name}`), name).toBe(
      scope === "read" ? AuthOrchestrationReadScope : AuthOrchestrationOperateScope,
    );
  }
});
