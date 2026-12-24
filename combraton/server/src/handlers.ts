import type { CallAnswer, CallError, CallInput, CallName, calls } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Stream from "effect/Stream";

import { notBuiltYet } from "./errors.ts";
import { Live } from "./live.ts";
import { getProject, saveProjectSetup } from "./project-setup.ts";
import { receipt } from "./receipt.ts";
import { answer, continueRun, endRun, startRun, stopStep } from "./runs.ts";
import { stepDetails } from "./step-details.ts";
import { archiveWork, changeWorkflow, createWork } from "./works.ts";

/** One function for every call of the page. The types ask for each call that is in the list. */
export type Handlers = {
  readonly [Name in CallName]: (
    input: CallInput<Name>,
  ) => (typeof calls)[Name]["stream"] extends true
    ? Stream.Stream<CallAnswer<Name>, CallError>
    : Effect.Effect<CallAnswer<Name>, CallError>;
};

/** Every service that some call needs. */
type Needs = Effect.Services<
  ReturnType<
    | typeof answer
    | typeof archiveWork
    | typeof changeWorkflow
    | typeof continueRun
    | typeof createWork
    | typeof endRun
    | typeof getProject
    | typeof receipt
    | typeof saveProjectSetup
    | typeof startRun
    | typeof stepDetails
    | typeof stopStep
  >
>;

const notYet = () => Effect.fail(notBuiltYet());
const nothingToWatchYet = () => Stream.fail(notBuiltYet());

/** Answers every call of the page. Each line names the function that does it, and does no more. */
export const makeHandlers = Effect.gen(function* () {
  const here = Effect.provideContext(yield* Effect.context<Needs>());
  const { watchAllWork, watchWork } = yield* Live;
  const handlers: Handlers = {
    watchAllWork,
    watchWork,
    watchTelegram: nothingToWatchYet,

    createWork: flow(createWork, here),
    changeWorkflow: flow(changeWorkflow, here),
    askForChange: notYet,
    archiveWork: flow(archiveWork, here),

    startRun: flow(startRun, here),
    answer: flow(answer, here),
    stopStep: flow(stopStep, here),
    continueRun: flow(continueRun, here),
    endRun: flow(endRun, here),
    stepDetails: flow(stepDetails, here),

    branchFrom: notYet,
    compare: notYet,
    merge: notYet,
    receipt: flow(receipt, here),

    getProject: flow(getProject, here),
    saveProjectSetup: flow(saveProjectSetup, here),
    saveDrawingRules: notYet,

    listTemplates: notYet,
    saveTemplate: notYet,
    removeTemplate: notYet,
    describeTemplate: notYet,

    listMemory: notYet,
    saveMemory: notYet,
    decideMemory: notYet,

    connectTelegram: notYet,
    allowTelegramAccount: notYet,
    disconnectTelegram: notYet,
  };
  return handlers;
});
