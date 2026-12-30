// The one list of what only a person decides. The server looks here on every call of its socket, which is
// the one way to our calls. A key that a program got from `combraton auth session issue` is no person.
import type { CallName } from "@combraton/drawing/views";
import {
  AuthOrchestrationOperateScope,
  EnvironmentAuthorizationError,
  ORCHESTRATION_V2_WS_METHODS,
  WS_METHODS,
} from "@combraton-base/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { isOfAPerson } from "../auth/EnvironmentAuth.ts";
import { isOurChat } from "./stepChats.ts";

/**
 * Each of our calls, and who may make it. "person" is for what a run must never decide about itself:
 * its answers, what leaves its folder, what is gone for good, and what agents are told as the person's word.
 * The programs of the person's computer are theirs too.
 */
export const callers = {
  answer: "person",
  // Both can go past a check that failed, and their note reaches the agents as the person's words.
  continueRun: "person",
  branchFrom: "person",
  // More work after an end, and a goal in the person's words. A program starts only a first run.
  runAgain: "person",
  startFromStep: "person",
  copyWork: "person",
  changeCopyGoal: "person",
  // It starts work again and again while nobody looks. Pausing is one too: an agent could hide by it
  // that nothing runs any more.
  saveSchedule: "person",
  pauseSchedule: "person",
  removeSchedule: "person",
  merge: "person",
  keepBranch: "person",
  openPullRequest: "person",
  // It opens a program on the person's computer.
  openInProgram: "person",
  removeOldFolder: "person",
  saveMemory: "person",
  decideMemory: "person",
  changeMemory: "person",
  // An agent reads these as what the person wants: the rules, the wish, and the blanks they filled.
  saveDrawingRules: "person",
  askForChange: "person",
  changeWorkflow: "person",
  // What is written there stands in the chat as the person's question.
  askWorkflow: "person",
  // An agent proposes them, and could have been talked into it by a text that it read.
  applyProposal: "person",
  takeBackProposal: "person",
  dismissProposal: "person",
  // An account that is allowed answers for the person.
  connectTelegram: "person",
  allowTelegramAccount: "person",

  watchAllWork: "anyone",
  watchWork: "anyone",
  watchCheck: "anyone",
  watchTelegram: "anyone",
  createWork: "anyone",
  stopDrawing: "anyone",
  archiveWork: "anyone",
  startRun: "anyone",
  listProposals: "anyone",
  showProposal: "anyone",
  listRuns: "anyone",
  showRun: "anyone",
  toRunAgain: "anyone",
  toSchedule: "anyone",
  startPlaces: "anyone",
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
  runFiles: "anyone",
  runFileLines: "anyone",
  runFilePicture: "anyone",
  toBranch: "anyone",
  toPullRequest: "anyone",
  listOldFolders: "anyone",
  getProject: "anyone",
  projectWork: "anyone",
  saveProjectSetup: "anyone",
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

// Our chats have doors of the app too. What comes through them counts as the person's: an answer, a
// message, more rights for the agent. So a program may only stop the work there and say what it has seen.
const commandsOfAProgram: ReadonlySet<string> = new Set([
  "thread.stop",
  "run.interrupt",
  "subagent.stop",
  "thread.visit",
  "thread.mark-unread",
]);

// Other calls that answer, write, or change where the agent works, in the chat that they name.
const callsIntoAChat: ReadonlySet<string> = new Set([
  ORCHESTRATION_V2_WS_METHODS.launchThread,
  WS_METHODS.threadsMoveWorkspace,
  WS_METHODS.threadHandoffStart,
  WS_METHODS.threadHandoffAdopt,
  WS_METHODS.secretsAnswerRequest,
  WS_METHODS.agentFeedbackAnswerRequest,
  WS_METHODS.peerLinksAnswerRequest,
  WS_METHODS.guestShareCreate,
  WS_METHODS.scheduledTasksUpsert,
  WS_METHODS.mcpAppsUpdateModelContext,
]);

const fieldsOf = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Unknown));

/** Whether a field that holds the name of a chat, such as `targetThreadId`, names one of ours. */
const namesOurChat = (fields: Readonly<Record<string, unknown>>) =>
  Object.entries(fields).some(
    ([name, value]) => /threadId$/i.test(name) && typeof value === "string" && isOurChat(value),
  );

const isIntoOurChat = (method: string, payload: unknown) => {
  const isCommand = method === ORCHESTRATION_V2_WS_METHODS.dispatchCommand;
  if (!isCommand && !callsIntoAChat.has(method)) return false;
  return Option.exists(
    fieldsOf(payload),
    (fields) =>
      namesOurChat(fields) && !(isCommand && commandsOfAProgram.has(String(fields["type"]))),
  );
};

// The app's own call shows any path, and on a Mac the Finder starts an app or a script that way.
const isForAPerson = (method: string, payload: unknown) =>
  method === WS_METHODS.shellOpenInEditor ||
  forAPerson.has(method) ||
  isIntoOurChat(method, payload);

/** What a program reads that wants a code for a link: whoever comes over a link can count as a person. */
export const NO_LINK_CODE =
  "Only a person can make a code that links computers, and this key belongs to a program. Use Settings, Sharing & access.";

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
