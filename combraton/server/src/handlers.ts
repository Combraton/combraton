import type { CallAnswer, CallError, CallInput, CallName, calls } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import { notBuiltYet } from "./errors.ts";

/** One function for every call of the page. The types ask for each call that is in the list. */
export type Handlers = {
  readonly [Name in CallName]: (
    input: CallInput<Name>,
  ) => (typeof calls)[Name]["stream"] extends true
    ? Stream.Stream<CallAnswer<Name>, CallError>
    : Effect.Effect<CallAnswer<Name>, CallError>;
};

const notYet = () => Effect.fail(notBuiltYet());
const nothingToWatchYet = () => Stream.fail(notBuiltYet());

/** Answers every call of the page. It is an effect so that it can take the services it needs. */
export const makeHandlers: Effect.Effect<Handlers> = Effect.succeed({
  watchAllWork: nothingToWatchYet,
  watchWork: nothingToWatchYet,
  watchTelegram: nothingToWatchYet,

  createWork: notYet,
  changeWorkflow: notYet,
  askForChange: notYet,
  archiveWork: notYet,

  startRun: notYet,
  answer: notYet,
  stopStep: notYet,
  continueRun: notYet,
  endRun: notYet,
  stepDetails: notYet,

  branchFrom: notYet,
  compare: notYet,
  merge: notYet,
  receipt: notYet,

  getProject: notYet,
  saveProjectSetup: notYet,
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
});
