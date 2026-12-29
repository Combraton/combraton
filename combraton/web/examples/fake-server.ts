// Joins the answers of all lanes. Add yours to the file of your lane, not here.
import { CallError } from "@combraton/drawing/views";

import type { Calls } from "../src/index.ts";
import { compareAnswers } from "./compare.ts";
import { filesAnswers } from "./files.ts";
import { followAnswers } from "./follow.ts";
import { type Answers, nothing } from "./lane.ts";
import { memoryAnswers } from "./memory.ts";
import { moreRunsAnswers } from "./more-runs.ts";
import { projectAnswers } from "./projects.ts";
import { publishAnswers } from "./publish.ts";
import { startAnswers } from "./start.ts";
import { lanes, rows, works } from "./works.ts";

const noStop = () => undefined;

// Nothing is kept, so a button changes nothing.
const always: Calls = {
  watchAllWork: (_input, onUpdate) => {
    onUpdate({ type: "whole", rows });
    return noStop;
  },
  watchWork: ({ workId }, onUpdate, onProblem) => {
    const work = works.get(workId);
    if (work) onUpdate({ type: "whole", work });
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
  watchCheck: (_input, onUpdate) => (onUpdate({ atWork: null }), noStop),
  watchTelegram: (_input, onUpdate) => {
    onUpdate({ state: "off", botName: null, problem: null, accounts: [] });
    return noStop;
  },
  ...startAnswers,
  ...followAnswers,
  ...moreRunsAnswers,
  ...compareAnswers,
  ...filesAnswers,
  ...publishAnswers,
  ...memoryAnswers,
  ...projectAnswers,
  askWorkflow: () => Promise.resolve({ chatId: "workflow-chat:example" }),
  listProposals: () => Promise.resolve({ proposals: [] }),
  showProposal: () =>
    Promise.reject(
      new CallError({
        reason: "notFound",
        message: "This proposal is no longer here.",
        nextAction: "Pick another one on the left.",
      }),
    ),
  applyProposal: nothing,
  takeBackProposal: nothing,
  dismissProposal: nothing,
  listOldFolders: () => Promise.resolve({ works: [] }),
  removeOldFolder: nothing,
  connectTelegram: nothing,
  allowTelegramAccount: nothing,
  disconnectTelegram: nothing,
};

const own: Readonly<Record<string, Answers>> = Object.assign(
  {},
  ...lanes.map((lane) => lane.answers),
);
const made = new Map<string, Calls>();

/** The calls of one example. The same object each time, so that a screen does not ask twice. */
export function callsOf(example: string): Calls {
  const calls = made.get(example) ?? { ...always, ...own[example] };
  made.set(example, calls);
  return calls;
}
