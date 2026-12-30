// Our calls over the app's own connection, for one server at a time.
import { subscribe } from "@combraton-base/client-runtime/rpc";
import {
  createEnvironmentRpcCommand,
  createEnvironmentSubscriptionAtomFamily,
  runAtomCommand,
} from "@combraton-base/client-runtime/state/runtime";
import type { EnvironmentId } from "@combraton-base/contracts";
import type { CallAnswer, CallError, CallInput } from "@combraton/drawing/views";
import {
  type Ask,
  type AskName,
  type Calls,
  connectionLost,
  type Watch,
  type WatchName,
} from "@combraton/web";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import { AsyncResult } from "effect/reactivity";
import * as Stream from "effect/Stream";

import { connectionAtomRuntime } from "../connection/runtime";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { environmentPresentations, environmentUnreachableAtom } from "../state/presentation";
import { problemOfAsk, problemOfWatch } from "./callProblem";
import { firstConnection } from "./firstConnection";

function ask<Name extends AskName>(environmentId: EnvironmentId, name: Name): Ask<Name> {
  const command = createEnvironmentRpcCommand(connectionAtomRuntime, {
    label: `combraton:${name}`,
    tag: `combraton.${name}`,
  });
  return async (input) => {
    await firstConnection(
      appAtomRegistry,
      environmentPresentations.connectionPhaseAtom(environmentId),
      environmentUnreachableAtom(environmentId),
    );
    const result = await runAtomCommand(
      appAtomRegistry,
      command,
      { environmentId, input },
      { reportFailure: false },
    );
    // The same list makes the call and `CallAnswer`, but the compiler cannot see it for any name.
    if (AsyncResult.isSuccess(result)) return result.value as CallAnswer<Name>;
    throw problemOfAsk(name, result.cause);
  };
}

// Tells `onProblem` when a connection that was there is gone. The first update after it comes back
// is the whole state again, which clears the problem.
function watchConnection(environmentId: EnvironmentId, onProblem: (problem: CallError) => void) {
  let connected = false;
  return appAtomRegistry.subscribe(
    environmentPresentations.connectionPhaseAtom(environmentId),
    (phase) => {
      if (phase === "connected") connected = true;
      else if (connected || phase === "offline" || phase === "error") onProblem(connectionLost());
    },
    { immediate: true },
  );
}

function watch<Name extends WatchName>(environmentId: EnvironmentId, name: Name): Watch<Name> {
  return (input, onUpdate, onProblem) => {
    // An atom keeps only its newest value, and a change must never be skipped. So each update goes
    // out from inside the stream.
    const updates = createEnvironmentSubscriptionAtomFamily(connectionAtomRuntime, {
      label: `combraton:${name}`,
      idleTtlMs: 0,
      subscribe: (asked: CallInput<Name>) =>
        subscribe(`combraton.${name}`, asked, {
          onExpectedFailure: (cause) => Effect.sync(() => onProblem(problemOfWatch(cause))),
          // The compiler cannot see that this is the answer of `name`, as in `ask`.
        }).pipe(Stream.tap((update) => Effect.sync(() => onUpdate(update as CallAnswer<Name>)))),
    })({ environmentId, input });
    const stopUpdates = appAtomRegistry.subscribe(
      updates,
      (result) => {
        if (AsyncResult.isFailure(result) && !Cause.hasInterruptsOnly(result.cause)) {
          onProblem(problemOfWatch(result.cause));
        }
      },
      { immediate: true },
    );
    const stopConnection = watchConnection(environmentId, onProblem);
    return () => {
      stopConnection();
      stopUpdates();
    };
  };
}

const watching = (server: EnvironmentId) => ({
  watchAllWork: watch(server, "watchAllWork"),
  watchWork: watch(server, "watchWork"),
  watchCheck: watch(server, "watchCheck"),
  watchTelegram: watch(server, "watchTelegram"),
});

const aboutFiles = (server: EnvironmentId) => ({
  runFiles: ask(server, "runFiles"),
  runFileLines: ask(server, "runFileLines"),
  runFilePicture: ask(server, "runFilePicture"),
  openInProgram: ask(server, "openInProgram"),
});

// All runs of a piece of work, one more, a copy, and those that a clock starts.
const aboutMoreRuns = (server: EnvironmentId) => ({
  listRuns: ask(server, "listRuns"),
  showRun: ask(server, "showRun"),
  toRunAgain: ask(server, "toRunAgain"),
  runAgain: ask(server, "runAgain"),
  startPlaces: ask(server, "startPlaces"),
  startFromStep: ask(server, "startFromStep"),
  copyWork: ask(server, "copyWork"),
  changeCopyGoal: ask(server, "changeCopyGoal"),
  toSchedule: ask(server, "toSchedule"),
  saveSchedule: ask(server, "saveSchedule"),
  pauseSchedule: ask(server, "pauseSchedule"),
  removeSchedule: ask(server, "removeSchedule"),
});

// The chat about a workflow, and what its agent proposed there.
const aboutChat = (server: EnvironmentId) => ({
  askWorkflow: ask(server, "askWorkflow"),
  listProposals: ask(server, "listProposals"),
  showProposal: ask(server, "showProposal"),
  applyProposal: ask(server, "applyProposal"),
  takeBackProposal: ask(server, "takeBackProposal"),
  dismissProposal: ask(server, "dismissProposal"),
});

const aboutTelegram = (server: EnvironmentId) => ({
  connectTelegram: ask(server, "connectTelegram"),
  allowTelegramAccount: ask(server, "allowTelegramAccount"),
  disconnectTelegram: ask(server, "disconnectTelegram"),
});

const makeCalls = (server: EnvironmentId): Calls => ({
  ...watching(server),
  createWork: ask(server, "createWork"),
  changeWorkflow: ask(server, "changeWorkflow"),
  askForChange: ask(server, "askForChange"),
  stopDrawing: ask(server, "stopDrawing"),
  archiveWork: ask(server, "archiveWork"),
  ...aboutChat(server),
  startRun: ask(server, "startRun"),
  ...aboutMoreRuns(server),
  answer: ask(server, "answer"),
  takeBackPermission: ask(server, "takeBackPermission"),
  stopStep: ask(server, "stopStep"),
  continueRun: ask(server, "continueRun"),
  endRun: ask(server, "endRun"),
  stepDetails: ask(server, "stepDetails"),
  chatRounds: ask(server, "chatRounds"),
  branchPlaces: ask(server, "branchPlaces"),
  chatGoal: ask(server, "chatGoal"),
  runLog: ask(server, "runLog"),
  branchFrom: ask(server, "branchFrom"),
  compare: ask(server, "compare"),
  toMerge: ask(server, "toMerge"),
  merge: ask(server, "merge"),
  receipt: ask(server, "receipt"),
  runResult: ask(server, "runResult"),
  ...aboutFiles(server),
  toBranch: ask(server, "toBranch"),
  keepBranch: ask(server, "keepBranch"),
  toPullRequest: ask(server, "toPullRequest"),
  openPullRequest: ask(server, "openPullRequest"),
  listOldFolders: ask(server, "listOldFolders"),
  removeOldFolder: ask(server, "removeOldFolder"),
  getProject: ask(server, "getProject"),
  projectWork: ask(server, "projectWork"),
  saveProjectSetup: ask(server, "saveProjectSetup"),
  saveDrawingRules: ask(server, "saveDrawingRules"),
  listTemplates: ask(server, "listTemplates"),
  saveTemplate: ask(server, "saveTemplate"),
  removeTemplate: ask(server, "removeTemplate"),
  describeTemplate: ask(server, "describeTemplate"),
  listMemory: ask(server, "listMemory"),
  saveMemory: ask(server, "saveMemory"),
  decideMemory: ask(server, "decideMemory"),
  changeMemory: ask(server, "changeMemory"),
  turnMemory: ask(server, "turnMemory"),
  ...aboutTelegram(server),
});

const made = new Map<EnvironmentId, Calls>();

/** The calls to one server. It gives the same object each time, so a screen does not ask twice. */
export function callsFor(environmentId: EnvironmentId): Calls {
  const known = made.get(environmentId);
  if (known) return known;
  const calls = makeCalls(environmentId);
  made.set(environmentId, calls);
  return calls;
}
