import type { CallAnswer, CallError, CallInput, CallName, calls } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Stream from "effect/Stream";

import { askForChange, stopDrawing } from "./ask-for-change.ts";
import { askWorkflow } from "./ask-workflow.ts";
import { branchFrom } from "./branch.ts";
import { branchPlaces } from "./branch-places.ts";
import { chatGoal } from "./chat-goal.ts";
import { chatRounds } from "./chat-rounds.ts";
import { compare } from "./compare.ts";
import { Live } from "./live.ts";
import { changeMemory, decideMemory, listMemory, saveMemory, turnMemory } from "./memory.ts";
import { merge, toMerge } from "./merge.ts";
import { applyProposal, dismissProposal, takeBackProposal } from "./decide-proposal.ts";
import { listProposals } from "./proposal-list.ts";
import { showProposal } from "./show-proposal.ts";
import { listOldFolders } from "./old-folders.ts";
import { getProject, saveProjectSetup } from "./project-setup.ts";
import { projectWork } from "./project-work.ts";
import { keepBranch, toBranch } from "./keep-branch.ts";
import { openInProgram } from "./open-in-program.ts";
import { openPullRequest, toPullRequest } from "./pull-request.ts";
import { receipt } from "./receipt.ts";
import { removeOldFolder } from "./remove-folder.ts";
import { runFileLines } from "./run-file-lines.ts";
import { runFilePicture } from "./run-file-picture.ts";
import { runFiles } from "./run-files.ts";
import { changeCopyGoal, copyWork } from "./copy-work.ts";
import { listRuns, showRun } from "./run-list.ts";
import { runLog } from "./run-log.ts";
import { runResult } from "./run-result.ts";
import { answer, continueRun, endRun, stopStep, takeBackPermission } from "./runs.ts";
import { saveDrawingRules } from "./rules.ts";
import { pauseSchedule, removeSchedule, saveSchedule, toSchedule } from "./schedule.ts";
import { startFromStep } from "./start-from-step.ts";
import { startPlaces } from "./start-places.ts";
import { runAgain, startRun } from "./start-run.ts";
import { stepDetails } from "./step-details.ts";
import { describeTemplate, listTemplates, removeTemplate, saveTemplate } from "./templates.ts";
import { toRunAgain } from "./to-run-again.ts";
import { watchCheck } from "./watch-check.ts";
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
    | typeof applyProposal
    | typeof takeBackProposal
    | typeof dismissProposal
    | typeof listProposals
    | typeof showProposal
    | typeof archiveWork
    | typeof askForChange
    | typeof askWorkflow
    | typeof branchFrom
    | typeof branchPlaces
    | typeof changeCopyGoal
    | typeof changeMemory
    | typeof changeWorkflow
    | typeof chatGoal
    | typeof chatRounds
    | typeof compare
    | typeof continueRun
    | typeof copyWork
    | typeof createWork
    | typeof decideMemory
    | typeof describeTemplate
    | typeof endRun
    | typeof getProject
    | typeof keepBranch
    | typeof listMemory
    | typeof listOldFolders
    | typeof listRuns
    | typeof listTemplates
    | typeof merge
    | typeof openInProgram
    | typeof openPullRequest
    | typeof projectWork
    | typeof receipt
    | typeof removeOldFolder
    | typeof removeTemplate
    | typeof runFileLines
    | typeof runFilePicture
    | typeof runFiles
    | typeof runAgain
    | typeof runLog
    | typeof runResult
    | typeof saveDrawingRules
    | typeof saveMemory
    | typeof saveProjectSetup
    | typeof saveTemplate
    | typeof showRun
    | typeof startFromStep
    | typeof startPlaces
    | typeof startRun
    | typeof stepDetails
    | typeof stopDrawing
    | typeof stopStep
    | typeof toBranch
    | typeof toMerge
    | typeof toPullRequest
    | typeof toRunAgain
    | typeof pauseSchedule
    | typeof removeSchedule
    | typeof saveSchedule
    | typeof toSchedule
    | typeof turnMemory
    | typeof watchCheck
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

/** The calls about what the agent in the chat about a workflow proposed. None of them proposes. */
const forProposals = ({ here, toItsEnd }: Effect.Success<typeof waysToAnswer>) => ({
  listProposals: flow(listProposals, here),
  showProposal: flow(showProposal, here),
  applyProposal: flow(applyProposal, toItsEnd),
  takeBackProposal: flow(takeBackProposal, toItsEnd),
  dismissProposal: flow(dismissProposal, toItsEnd),
});

/** The calls about all runs of a piece of work, about one more, and about those that a clock starts. */
const forMoreRuns = ({ here, toItsEnd }: Effect.Success<typeof waysToAnswer>) => ({
  copyWork: flow(copyWork, toItsEnd),
  changeCopyGoal: flow(changeCopyGoal, toItsEnd),
  listRuns: flow(listRuns, here),
  showRun: flow(showRun, here),
  startRun: flow(startRun, toItsEnd),
  toRunAgain: flow(toRunAgain, here),
  runAgain: flow(runAgain, toItsEnd),
  startPlaces: flow(startPlaces, here),
  startFromStep: flow(startFromStep, toItsEnd),
  toSchedule: flow(toSchedule, here),
  saveSchedule: flow(saveSchedule, toItsEnd),
  pauseSchedule: flow(pauseSchedule, toItsEnd),
  removeSchedule: flow(removeSchedule, toItsEnd),
});

/** Answers the calls of the page. Each line names the function that does it, and does no more. */
export const makeHandlers = Effect.gen(function* () {
  const ways = yield* waysToAnswer;
  const { here, toItsEnd } = ways;
  const { watchAllWork, watchWork } = yield* Live;
  return {
    watchAllWork,
    watchWork,
    watchCheck: flow(watchCheck, here, Stream.unwrap),
    createWork: (input) => toItsEnd(createWork(input)),
    changeWorkflow: flow(changeWorkflow, toItsEnd),
    askForChange: flow(askForChange, toItsEnd),
    stopDrawing: flow(stopDrawing, toItsEnd),
    archiveWork: flow(archiveWork, toItsEnd),
    askWorkflow: flow(askWorkflow, toItsEnd),

    ...forProposals(ways),
    ...forMoreRuns(ways),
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
    runFilePicture: flow(runFilePicture, here),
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
