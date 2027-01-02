// oxlint-disable effecttsgo/global-date -- Screen code with no Effect runtime.
// What the person can do about each reason a run stands still, in words.
import { type AgentId, agentNames, stoppedHalfway } from "@combraton/drawing";
import type { Pause, RunView, Trouble } from "@combraton/drawing/views";

import type { ChatProblem } from "../host.ts";

/** What is known about a paused run beyond the server's own sentence. */
export interface TroubleFacts {
  /** The agent of the step, or `null` when it is no agent's. */
  readonly agent: AgentId | null;
  /** A check or a review that did not pass, as `goingOn` says it. */
  readonly unproved: "check" | "review" | null;
  /** When a usage limit ends, if the agent said so. */
  readonly resetsAt: string | null;
  readonly now: number;
}

// A shell ends a command so that it may not run (126) or does not find (127, on Windows 9009).
const notRun: readonly (number | null)[] = [126, 127, 9009];

const neverRan = ({ output }: Pause): boolean =>
  output?.startsWith("The command could not run.") ?? false;

/**
 * Whether a check proved nothing because its command, or a program that it calls, did not run.
 * Parts of it may have run before.
 */
export const couldNotStart = (pause: Pause): boolean =>
  (pause.why === "checkFailed" || pause.why === "loopLimit") &&
  (notRun.includes(pause.exitCode) || neverRan(pause));

// A drawing that has run cannot be edited any more, so a typing mistake in a command stays in it.
const wrongCommand =
  "Is the command wrong? It cannot be changed in this work. End the run and start a new workflow with the right command.";

function notRunSentence(pause: Pause): string {
  if (neverRan(pause)) {
    return `The command did not start, so nothing was checked. Make it work on this computer, then run the check again. ${wrongCommand}`;
  }
  const what = pause.exitCode === 126 ? "could not be run" : "was not found";
  return `A program that the command needs ${what}, so nothing is proved. Install it and run the check again, or send it back with a note. ${wrongCommand}`;
}

/** Whether going on means that the same thing is tried once more. */
export const triesAgain = ({ why, stepId }: Pause): boolean =>
  why === "prepareFailed" || (why === "restarted" && stepId === null);

/** The agent of the step where the run stands still, or `null` when it is no agent's. */
export function agentOf(run: RunView, { stepId }: Pause): AgentId | null {
  const step = run.workflow.steps.find((one) => one.id === stepId);
  return step && "agent" in step ? step.agent : null;
}

/** Whether the person enters a key for this agent. All others have a sign-in. */
export const worksWithKey = (agent: AgentId | null): boolean => agent === "minimax";

/** When a usage limit ends: what the agent last told says, or `null` when it does not. */
export const latestReset = (problems: readonly ChatProblem[]): string | null =>
  problems.findLast((one) => one.kind === "told")?.resetsAt ?? null;

// Both pause a run in the same way, but then nothing is used up: too many asked at the same time.
const isOnlyBusy = ({ text }: Pause): boolean => /^\w+ is busy\./.test(text);

function resetSentence(pause: Pause, { resetsAt, now }: TroubleFacts): string {
  const at = resetsAt === null ? Number.NaN : Date.parse(resetsAt);
  if (Number.isNaN(at) && isOnlyBusy(pause)) return "Press Continue in a few minutes.";
  if (Number.isNaN(at)) return "Press Continue when the limit is reset.";
  if (at <= now) return "The limit has been reset. Press Continue.";
  const time = new Date(at);
  const clock = time.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const today = time.toDateString() === new Date(now).toDateString();
  const day = time.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return `The limit is reset at ${clock}${today ? "" : ` on ${day}`}. Press Continue then.`;
}

const sentences: Readonly<Partial<Record<Trouble, string>>> = {
  youStopped: "Continue goes on where it stopped.",
  runEnded: "End the run once more, or press Continue to go on where it stopped.",
  crashed: "It was started again once by itself and broke off again. Continue tries once more.",
  restarted: "Continue goes on where the agent was.",
  agentFailed: "Continue tries again.",
  noResult: "Redo it with a note that says what you want back.",
  folderMissing: "Nothing can go on without it. End the run and start the work again.",
  prepareFailed: "Read what it printed. If the command is wrong, change it. If not, try again.",
};

// A problem of our own, not of the drawing: no command printed anything, and no agent worked.
const isOurs = ({ why, stepId, output }: Pause): boolean =>
  (why === "prepareFailed" && output === null) || (why === "restarted" && stepId === null);

// The person can take the step out of the workflow while the run waits. Then the pause is at no step.
const tooLongSentence = ({ stepId }: Pause): string =>
  stepId === null
    ? "This step is not in the workflow any more. Continue goes on without it."
    : "Continue counts the letters again, and starts the step only when they fit.";

/** The one thing to do next, under the server's sentence. `null` for a check that failed. */
export function nextSentence(pause: Pause, facts: TroubleFacts): string | null {
  // Only a lost folder and a merge that was cut off leave nothing but the end. The latter says it all.
  if (pause.why !== "folderMissing" && pause.actions.every((one) => one === "end")) return null;
  if (pause.isTooLong) return tooLongSentence(pause);
  if (couldNotStart(pause)) return notRunSentence(pause);
  if (isOurs(pause)) return "Try again, or end the run.";
  if (stoppedHalfway(pause.why) && facts.unproved === "check") {
    return "The check did not finish, so nothing is proved. Run it again, or go on without this proof.";
  }
  if (pause.why === "signedOut") {
    if (worksWithKey(facts.agent)) {
      return "Enter the key again in the settings, then press Continue.";
    }
    const name = facts.agent === null ? "the agent" : agentNames[facts.agent];
    return `Sign in to ${name} in the settings, then press Continue.`;
  }
  return pause.why === "limitReached"
    ? resetSentence(pause, facts)
    : (sentences[pause.why] ?? null);
}
