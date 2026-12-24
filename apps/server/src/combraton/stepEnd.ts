// How the end of a chat's turn becomes the end of a step.
import { emptyEnd, endOfAnswer, ReviewAnswer, StepAnswer, type StartStep } from "@combraton/runner";
import type { StepEnd } from "@combraton/runner";
import type { OrchestrationV2ProviderFailure, OrchestrationV2Run } from "@combraton-base/contracts";
import {
  SUBAGENT_RESULT_TURN_ITEM_TYPES,
  subagentResultForRun,
} from "@combraton-base/provider-core/server/subagentProjection";
import * as Effect from "effect/Effect";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { jsonSchemaOf } from "../workflows/workflow.ts";
import { nameOfInstance, signedOut, signInFirst } from "./stepAgents.ts";
import { cannot } from "./stepChats.ts";

/** What an agent is told to hand back as data at the end of a step. */
export const answerSchema = (kind: StartStep["kind"]) =>
  jsonSchemaOf(kind === "review" ? ReviewAnswer : StepAnswer);

/** Whether the turn of a step was asked for a verdict, read from what it was asked to hand back. */
export const kindOf = ({ outputSchema }: OrchestrationV2Run): StartStep["kind"] =>
  JSON.stringify(outputSchema ?? {}).includes('"verdict"') ? "review" : "agent";

const failed = (why: StepEnd["why"], reason: string): StepEnd => ({
  ...emptyEnd,
  outcome: "failed",
  why,
  reason,
});

/** The end of a step that somebody stopped. */
export const stoppedEnd: StepEnd = {
  ...emptyEnd,
  outcome: "stopped",
  why: "youStopped",
  reason: "You stopped this step.",
};

// Both agents say it only in words when the login is gone in the middle of the work.
const saysSignedOut = (message: string) =>
  /could not authenticate|not signed in|not logged in|please run \/login|sign in again/i.test(
    message,
  );

const endOfFailure = Effect.fnUntraced(function* (
  { providerInstanceId }: OrchestrationV2Run,
  failure: OrchestrationV2ProviderFailure | undefined,
) {
  const name = nameOfInstance(providerInstanceId);
  const message = failure?.message ?? "";
  if (failure?.class === "usage_limit") {
    return failed("limitReached", `${name} has reached its limit. Continue when it is reset.`);
  }
  if (saysSignedOut(message) || (yield* signedOut(providerInstanceId))) {
    return failed("signedOut", signInFirst(name));
  }
  if (failure?.class === "transport_error") {
    return failed("crashed", `${name} broke off in the middle of the work.`);
  }
  return failed("agentFailed", message === "" ? `${name} ended with an error.` : message);
});

/** The end of a step whose last turn is this one. */
export const endOfTurn = Effect.fn("stepRunner.endOfTurn")(function* (turn: OrchestrationV2Run) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const unread = Effect.mapError(cannot("The answer of the agent could not be read."));
  if (turn.status === "completed") {
    const records = yield* threads
      .getThreadRecords(turn.threadId, ["messages", "turnItems", "providerTurns"], {
        messageRoles: ["assistant"],
        messageRunIds: [turn.id],
        turnItemRunId: turn.id,
        turnItemTypes: SUBAGENT_RESULT_TURN_ITEM_TYPES,
        providerTurnAttemptIds: turn.activeAttemptId === null ? [] : [turn.activeAttemptId],
      })
      .pipe(unread);
    const said = subagentResultForRun(records, turn).text;
    return endOfAnswer(kindOf(turn), turn.output?.value, said);
  }
  const { turnItems } = yield* threads
    .getThreadRecords(turn.threadId, ["turnItems"], {
      turnItemRunId: turn.id,
      turnItemTypes: ["error", "system_notice"],
    })
    .pipe(unread);
  if (turn.status === "failed") {
    const error = turnItems.findLast((item) => item.type === "error");
    return yield* endOfFailure(turn, error?.type === "error" ? error.failure : undefined);
  }
  // The app writes this notice into each turn that it cut off, and no turn it could go on with.
  const cutOff = turnItems.some(
    ({ type, title }) =>
      type === "system_notice" && (title === "Server restarted" || title === "Server shut down"),
  );
  return cutOff
    ? failed("restarted", "The app was restarted while the agent worked on this step.")
    : stoppedEnd;
});
