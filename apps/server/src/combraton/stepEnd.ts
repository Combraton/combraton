// How the end of a chat's turn becomes the end of a step.
import {
  emptyEnd,
  endOfAnswer,
  ReviewAnswer,
  type StartStep,
  StepAnswer,
  type StepEnd,
  stoppedEnd,
} from "@combraton/runner";
import {
  latestProviderTurnForAttempt,
  type OrchestrationV2ProviderFailure,
  type OrchestrationV2Run,
  type OrchestrationV2TurnItem,
} from "@combraton-base/contracts";
import {
  SUBAGENT_RESULT_TURN_ITEM_TYPES,
  subagentResultForRun,
} from "@combraton-base/provider-core/server/subagentProjection";
import * as Effect from "effect/Effect";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { jsonSchemaOf } from "../workflows/workflow.ts";
import { nameOfInstance, signInFirst } from "./agents.ts";
import { endOfMiniMax } from "./agentsMiniMax.ts";
import { withoutMiniMaxKey } from "./agentsMiniMaxStart.ts";
import { signedOut } from "./stepAgents.ts";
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

// What an agent says only in words when the login is gone in the middle of the work, and the app's
// own sentence for it.
const saysSignedOut =
  /could not authenticate|not signed in|not logged in|please run \/login|sign in again|needs you to sign in/i;
// The app's own sentences when the program of an agent ended by itself.
const saysBrokeOff = /provider event stream closed unexpectedly|provider process exited/i;
const saysNoAccess = /provider process exited[\s\S]*\(EPERM\)/i;
const saysTooLong =
  /request is too large for the provider|exceeds the model's context window|context refilled too quickly/i;
// The app's own words, which mean nothing to the person.
const saysOtherwise = /\b(provider|turn|server logs|thread)\b/i;

/** What a failure means for the step, in our words: who, what happened and what to do. */
const endOfFailure = Effect.fnUntraced(function* (
  { providerInstanceId }: OrchestrationV2Run,
  told: OrchestrationV2ProviderFailure | undefined,
  lastText: string,
) {
  const name = nameOfInstance(providerInstanceId);
  const message = withoutMiniMaxKey(told?.message ?? "");
  const failure = told && { ...told, message };
  const ofMiniMax =
    failure && endOfMiniMax(providerInstanceId, failure, withoutMiniMaxKey(lastText));
  if (ofMiniMax !== undefined) return failed(ofMiniMax.why, ofMiniMax.message);
  if (failure?.class === "usage_limit") {
    return failed("limitReached", `${name} has reached its limit. Continue when it is reset.`);
  }
  if (saysSignedOut.test(message) || (yield* signedOut(providerInstanceId))) {
    return failed("signedOut", signInFirst(providerInstanceId));
  }
  // A second agent would be refused too, so this is no crash.
  if (saysNoAccess.test(message)) {
    return failed(
      "agentFailed",
      `${name} may not open the files of this project. Allow it for Combraton in the system settings, under “Files and Folders”, then continue.`,
    );
  }
  if (failure?.class === "transport_error" || saysBrokeOff.test(message)) {
    return failed(
      "crashed",
      `${name} broke off in the middle of the work. Continue to let it try again.`,
    );
  }
  if (saysTooLong.test(message)) {
    return failed(
      "agentFailed",
      `The chat with ${name} has become too long. Redo the step to start a new one.`,
    );
  }
  yield* Effect.logWarning("An agent ended with an error", { providerInstanceId, failure });
  return failed(
    "agentFailed",
    message === "" || saysOtherwise.test(message)
      ? `${name} ended with an error. Continue to let it try again.`
      : message,
  );
});

const unread = Effect.mapError(cannot("The answer of the agent could not be read."));

/**
 * What the agent said at the end of a turn, and nothing when it said nothing. The app adds sentences
 * of its own for the agent that gave out a task. The next step would read them as words of this one.
 * Why a hook stopped the agent stays behind its words: it says how far the work came.
 */
export const saidIn = Effect.fn("stepRunner.saidIn")(function* (turn: OrchestrationV2Run) {
  const records = yield* (yield* ThreadManagement.ThreadManagementService)
    .getThreadRecords(turn.threadId, ["messages", "turnItems"], {
      messageRoles: ["assistant"],
      messageRunIds: [turn.id],
      turnItemRunId: turn.id,
      turnItemTypes: SUBAGENT_RESULT_TURN_ITEM_TYPES,
    })
    .pipe(unread);
  // Without the turns of the provider it does not add which model ran.
  const { text, messageId, turnItemId } = subagentResultForRun(
    { ...records, providerTurns: [] },
    turn,
  );
  return messageId === null && turnItemId === null ? "" : text;
});

const cutOffEnd = failed("restarted", "The app was restarted while the agent worked on this step.");

/** Whether a restart of the app cut a turn off, as the app notes in the turn itself. */
const isCutOff = ({ type, title }: OrchestrationV2TurnItem) =>
  type === "system_notice" && (title === "Server restarted" || title === "Server shut down");

/**
 * The end of a step whose agent did nothing yet when the app was restarted, or `null`. Its agent may
 * never have got the brief, and in a copied chat it would go on with the step of the first path.
 */
export const endBeforeWork = Effect.fn("stepRunner.endBeforeWork")(function* (
  turn: OrchestrationV2Run,
) {
  if (turn.status !== "cancelled") return null;
  const { turnItems } = yield* (yield* ThreadManagement.ThreadManagementService)
    .getThreadRecords(turn.threadId, ["turnItems"], { turnItemRunId: turn.id })
    .pipe(unread);
  // What the agent itself did names its turn. What the app did before, such as the folder, does not.
  const didNothing = turnItems.every(({ providerTurnId }) => providerTurnId === null);
  return didNothing && turnItems.some(isCutOff) ? cutOffEnd : null;
});

// The same model is written in several ways: with its window or its day behind it, or the seller before it.
const plainId = (model: string) =>
  model
    .toLowerCase()
    .replace(/\[.*\]$/, "")
    .replace(/^.*anthropic[./]/, "")
    .replace(/-v\d+(:\d+)?$/, "")
    .replace(/[-@]\d{8}$/, "");

/**
 * The model that the program of an agent says it worked with, when that is not the one it was asked for:
 * an organization may not allow it, or it was too busy. Nothing when it is the same, or not told.
 */
export const otherModelOf = Effect.fn("stepRunner.otherModelOf")(function* (
  turn: OrchestrationV2Run,
) {
  const { providerTurns } = yield* (yield* ThreadManagement.ThreadManagementService)
    .getThreadRecords(turn.threadId, ["providerTurns"])
    .pipe(unread);
  const model = latestProviderTurnForAttempt(providerTurns, turn.activeAttemptId)?.model;
  const isSame = model === undefined || plainId(model) === plainId(turn.modelSelection.model);
  return isSame ? {} : { workedWith: model };
});

/** The end of a step whose last turn is this one. */
export const endOfTurn = Effect.fn("stepRunner.endOfTurn")(function* (turn: OrchestrationV2Run) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  if (turn.status === "completed") {
    return endOfAnswer(kindOf(turn), turn.output?.value, yield* saidIn(turn));
  }
  const { turnItems } = yield* threads
    .getThreadRecords(turn.threadId, ["turnItems"], {
      turnItemRunId: turn.id,
      turnItemTypes: ["error", "system_notice", "assistant_message"],
    })
    .pipe(unread);
  if (turn.status === "failed") {
    const error = turnItems.findLast((item) => item.type === "error");
    const last = turnItems.findLast((item) => item.type === "assistant_message");
    return yield* endOfFailure(
      turn,
      error?.type === "error" ? error.failure : undefined,
      last?.type === "assistant_message" ? last.text : "",
    );
  }
  return turnItems.some(isCutOff) ? cutOffEnd : stoppedEnd;
});
