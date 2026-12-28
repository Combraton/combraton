import type { CallAnswer, CallError, CallInput, CallName, calls } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Stream from "effect/Stream";

import { askForChange, stopDrawing } from "./ask-for-change.ts";
import { branchFrom } from "./branch.ts";
import { branchPlaces } from "./branch-places.ts";
import { chatGoal } from "./chat-goal.ts";
import { chatRounds } from "./chat-rounds.ts";
import { compare } from "./compare.ts";
import { Live } from "./live.ts";
import { changeMemory, decideMemory, listMemory, saveMemory, turnMemory } from "./memory.ts";
import { merge, toMerge } from "./merge.ts";
import { listOldFolders } from "./old-folders.ts";
import { getProject, saveProjectSetup } from "./project-setup.ts";
import { projectWork } from "./project-work.ts";
import { keepBranch, toBranch } from "./keep-branch.ts";
import { openInProgram } from "./open-in-program.ts";
import { openPullRequest, toPullRequest } from "./pull-request.ts";
import { receipt } from "./receipt.ts";
import { removeOldFolder } from "./remove-folder.ts";
import { runFileLines } from "./run-file-lines.ts";
import { runFiles } from "./run-files.ts";
import { runLog } from "./run-log.ts";
import { runResult } from "./run-result.ts";
import { answer, continueRun, endRun, startRun, stopStep, takeBackPermission } from "./runs.ts";
import { saveDrawingRules } from "./rules.ts";
import { stepDetails } from "./step-details.ts";
import { describeTemplate, listTemplates, removeTemplate, saveTemplate } from "./templates.ts";
import { archiveWork, changeWorkflow, createWork } from "./works.ts";

/** The calls that the app answers itself, because it has the place for the key of the bot. */
type TelegramCall =
  | "watchTelegram"
  | "connectTelegram"
  | "allowTelegramAccount"
  | "disconnectTelegram";

/** One function for every other call of the page. The types ask for each call that is in the list. */
export type Handlers = {
  readonly [Name in Exclude<CallName, TelegramCall>]: (
    input: CallInput<Name>,
  ) => (typeof calls)[Name]["stream"] extends true
    ? Stream.Stream<CallAnswer<Name>, CallError>
    : Effect.Effect<CallAnswer<Name>, CallError>;
};

/** Every service that some call needs. */
type Needs = Effect.Services<
  ReturnType<
    | typeof answer
    | typeof takeBackPermission
    | typeof archiveWork
    | typeof askForChange
    | typeof branchFrom
    | typeof branchPlaces
    | typeof changeMemory
    | typeof changeWorkflow
    | typeof chatGoal
    | typeof chatRounds
    | typeof compare
    | typeof continueRun
    | typeof createWork
    | typeof decideMemory
    | typeof describeTemplate
    | typeof endRun
    | typeof getProject
    | typeof keepBranch
    | typeof listMemory
    | typeof listOldFolders
    | typeof listTemplates
    | typeof merge
    | typeof openInProgram
    | typeof openPullRequest
    | typeof projectWork
    | typeof receipt
    | typeof removeOldFolder
    | typeof removeTemplate
    | typeof runFileLines
    | typeof runFiles
    | typeof runLog
    | typeof runResult
    | typeof saveDrawingRules
    | typeof saveMemory
    | typeof saveProjectSetup
    | typeof saveTemplate
    | typeof startRun
    | typeof stepDetails
    | typeof stopDrawing
    | typeof stopStep
    | typeof toBranch
    | typeof toMerge
    | typeof toPullRequest
    | typeof turnMemory
  >
>;

// The two ways to do the work of a call, with every service that it needs.
const waysToAnswer = Effect.map(Effect.context<Needs>(), (services) => {
  const here = Effect.provideContext(services);
  // The page may go away. What changes something is done to its end, or it is saved and never shown.
  const toItsEnd = <A, E, R extends Needs>(work: Effect.Effect<A, E, R>) =>
    here(Effect.uninterruptible(work));
  return { here, toItsEnd };
});

/** The calls that are about a project and not about one piece of work. */
const forProject = ({ here, toItsEnd }: Effect.Success<typeof waysToAnswer>) => ({
  getProject: flow(getProject, here),
  projectWork: flow(projectWork, here),
  saveProjectSetup: flow(saveProjectSetup, toItsEnd),
  saveDrawingRules: flow(saveDrawingRules, toItsEnd),

  listTemplates: flow(listTemplates, here),
  saveTemplate: flow(saveTemplate, toItsEnd),
  removeTemplate: flow(removeTemplate, toItsEnd),
  // It saves nothing, so it ends when the page goes away.
  describeTemplate: flow(describeTemplate, here),

  listMemory: flow(listMemory, here),
  saveMemory: flow(saveMemory, toItsEnd),
  decideMemory: flow(decideMemory, toItsEnd),
  changeMemory: flow(changeMemory, toItsEnd),
  turnMemory: flow(turnMemory, toItsEnd),
});

/** Answers the calls of the page. Each line names the function that does it, and does no more. */
export const makeHandlers = Effect.gen(function* () {
  const ways = yield* waysToAnswer;
  const { here, toItsEnd } = ways;
  const { watchAllWork, watchWork } = yield* Live;
  return {
    watchAllWork,
    watchWork,
    createWork: flow(createWork, toItsEnd),
    changeWorkflow: flow(changeWorkflow, toItsEnd),
    askForChange: flow(askForChange, toItsEnd),
    stopDrawing: flow(stopDrawing, toItsEnd),
    archiveWork: flow(archiveWork, toItsEnd),

    startRun: flow(startRun, toItsEnd),
    answer: flow(answer, toItsEnd),
    takeBackPermission: flow(takeBackPermission, toItsEnd),
    stopStep: flow(stopStep, toItsEnd),
    continueRun: flow(continueRun, toItsEnd),
    endRun: flow(endRun, toItsEnd),
    stepDetails: flow(stepDetails, here),
    chatRounds: flow(chatRounds, here),
    chatGoal: flow(chatGoal, here),
    runLog: flow(runLog, here),

    branchPlaces: flow(branchPlaces, here),
    branchFrom: flow(branchFrom, toItsEnd),
    compare: flow(compare, here),
    toMerge: flow(toMerge, here),
    merge: flow(merge, toItsEnd),
    receipt: flow(receipt, here),
    runResult: flow(runResult, here),
    runFiles: flow(runFiles, here),
    runFileLines: flow(runFileLines, here),
    openInProgram: flow(openInProgram, toItsEnd),
    toBranch: flow(toBranch, here),
    keepBranch: flow(keepBranch, toItsEnd),
    toPullRequest: flow(toPullRequest, here),
    openPullRequest: flow(openPullRequest, toItsEnd),
    listOldFolders: () => here(listOldFolders()),
    removeOldFolder: flow(removeOldFolder, toItsEnd),

    ...forProject(ways),
  } satisfies Handlers;
});
