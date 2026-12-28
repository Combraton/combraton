// The one list of what only a person decides. The server looks here on every call of its socket, which is
// the one way to our calls. A key that a program got from `combraton auth session issue` is no person.
import type { CallName } from "@combraton/drawing/views";
import {
  AuthOrchestrationOperateScope,
  EnvironmentAuthorizationError,
  ORCHESTRATION_V2_WS_METHODS,
} from "@combraton-base/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { isOfAPerson } from "../auth/EnvironmentAuth.ts";
import { isOurChat } from "./stepChats.ts";

/**
 * Each of our calls, and who may make it. "person" is for what a run must never decide about itself:
 * its answers, what leaves its folder, what is gone for good, and what agents are told as the person's word.
 */
export const callers = {
  answer: "person",
  // Both can go past a check that failed, and their note reaches the agents as the person's words.
  continueRun: "person",
  branchFrom: "person",
  merge: "person",
  keepBranch: "person",
  openPullRequest: "person",
  removeOldFolder: "person",
  saveMemory: "person",
  decideMemory: "person",
  changeMemory: "person",
  // An account that is allowed answers for the person.
  connectTelegram: "person",
  allowTelegramAccount: "person",

  watchAllWork: "anyone",
  watchWork: "anyone",
  watchTelegram: "anyone",
  createWork: "anyone",
  changeWorkflow: "anyone",
  askForChange: "anyone",
  stopDrawing: "anyone",
  archiveWork: "anyone",
  startRun: "anyone",
  takeBackPermission: "anyone",
  stopStep: "anyone",
  endRun: "anyone",
  stepDetails: "anyone",
  chatRounds: "anyone",
  chatGoal: "anyone",
  runLog: "anyone",
  branchPlaces: "anyone",
  compare: "anyone",
  toMerge: "anyone",
  receipt: "anyone",
  runResult: "anyone",
  toBranch: "anyone",
  toPullRequest: "anyone",
  listOldFolders: "anyone",
  getProject: "anyone",
  projectWork: "anyone",
  saveProjectSetup: "anyone",
  saveDrawingRules: "anyone",
  listTemplates: "anyone",
  saveTemplate: "anyone",
  removeTemplate: "anyone",
  describeTemplate: "anyone",
  listMemory: "anyone",
  turnMemory: "anyone",
  disconnectTelegram: "anyone",
} as const satisfies Record<CallName, "person" | "anyone">;

const forAPerson: ReadonlySet<string> = new Set(
  Object.entries(callers).flatMap(([name, who]) => (who === "person" ? [`combraton.${name}`] : [])),
);

// The chat of a step has a box for the same question, and its answer comes as a command of the chat.
const readChatAnswer = Schema.decodeUnknownOption(
  Schema.Struct({
    type: Schema.Literals(["runtime-request.respond", "thread.user-input.dismiss"]),
    threadId: Schema.String,
  }),
);

const isForAPerson = (method: string, payload: unknown) =>
  forAPerson.has(method) ||
  (method === ORCHESTRATION_V2_WS_METHODS.dispatchCommand &&
    Option.exists(readChatAnswer(payload), ({ threadId }) => isOurChat(threadId)));

/**
 * Why this call is refused, or `null` when it may go on. `subject` says how the session began. A session
 * that does not say it is no person.
 */
export const refusalOf = (method: string, payload: unknown, subject: string | undefined) =>
  !isForAPerson(method, payload) || (subject !== undefined && isOfAPerson(subject))
    ? null
    : new EnvironmentAuthorizationError({
        message:
          "Only a person can do this, and this key belongs to a program. Press this in the app.",
        requiredScope: AuthOrchestrationOperateScope,
      });
