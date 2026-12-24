import type { WorkUpdate } from "@combraton/drawing/views";
import { CallError } from "@combraton/drawing/views";

import type { Calls } from "../src/index.ts";
import { comparison, memories, project, receipt, stepDetails, templates } from "./answers.ts";
import { rows, works } from "./works.ts";

const nothing = () => Promise.resolve({});
const noStop = () => undefined;

const latestRound = (runId: string, stepId: string): number =>
  [...works.values()]
    .flatMap(({ runs }) => runs)
    .find((run) => run.runId === runId)
    ?.steps.find((step) => step.stepId === stepId)?.round ?? 1;

/** Answers every call from the examples. It keeps nothing, so a button changes nothing. */
export const fakeCalls: Calls = {
  watchAllWork: (_input, onUpdate) => {
    onUpdate({ type: "whole", rows });
    return noStop;
  },
  watchWork: ({ workId }, onUpdate, onProblem) => {
    const work = works.get(workId);
    const whole: WorkUpdate | null = work ? { type: "whole", work } : null;
    if (whole) onUpdate(whole);
    else {
      onProblem(
        new CallError({
          reason: "notFound",
          message: "This work is no longer here.",
          nextAction: "Pick another one on the left.",
        }),
      );
    }
    return noStop;
  },
  watchTelegram: (_input, onUpdate) => {
    onUpdate({ state: "off", botName: null, problem: null, accounts: [] });
    return noStop;
  },

  createWork: () => Promise.resolve({ workId: "drawing" }),
  changeWorkflow: () =>
    Promise.resolve({
      problems: [],
      canRun: true,
      change: { sentence: "The review now comes before the tests." },
    }),
  askForChange: nothing,
  archiveWork: nothing,

  // The example project was never asked how to prepare a folder, so Run opens the question.
  startRun: () =>
    Promise.reject(
      new CallError({
        reason: "setupNeeded",
        message: "This project was never run.",
        nextAction: "Say how to prepare its folder.",
      }),
    ),
  answer: nothing,
  stopStep: nothing,
  continueRun: nothing,
  endRun: nothing,
  stepDetails: ({ runId, stepId, round }) =>
    Promise.resolve(stepDetails(runId, stepId, round ?? latestRound(runId, stepId))),

  branchFrom: () => Promise.resolve({ runId: "two-paths-run-2" }),
  compare: () => Promise.resolve(comparison),
  merge: () => Promise.resolve({ result: "notProved", list: ["The admin page"] }),
  receipt: ({ runId }) => Promise.resolve(receipt(runId)),

  getProject: () => Promise.resolve(project),
  saveProjectSetup: nothing,
  saveDrawingRules: nothing,

  listTemplates: () => Promise.resolve({ templates }),
  saveTemplate: () => Promise.resolve({ template: templates[0] ?? null, problems: [] }),
  removeTemplate: nothing,
  describeTemplate: () =>
    Promise.resolve({ workflow: templates[0]?.workflow ?? null, problems: [], canRun: true }),

  listMemory: () => Promise.resolve({ memories }),
  saveMemory: () => Promise.resolve({ memoryId: "memory-5" }),
  decideMemory: nothing,

  connectTelegram: nothing,
  allowTelegramAccount: nothing,
  disconnectTelegram: nothing,
};
