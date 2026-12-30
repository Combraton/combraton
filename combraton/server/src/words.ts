// The sentences of a run, for a person who sees the drawing for the first time.
import {
  agentNames,
  asSentence,
  listed,
  notAllChecked,
  type Step,
  youStopped,
} from "@combraton/drawing";
import { type OpenRequest, plainWorkingLines, type StepView } from "@combraton/drawing/views";
import type { CommandFiles } from "@combraton/runner";

import { type Progress, stepOf } from "./progress.ts";
import type { Proof } from "./proof.ts";

const MOST_FILE_NAMES = 2;

/** Names files for a card, which has room for two: "a.ts, b.ts and 3 more files". */
export function fileNames(files: readonly string[]): string {
  const more = files.length - MOST_FILE_NAMES;
  const rest = more > 0 ? [more === 1 ? "1 more file" : `${more} more files`] : [];
  return listed([...files.slice(0, MOST_FILE_NAMES), ...rest]);
}

const MOST_NAMED = 3;

/** Names some files of a list that may be longer: "a.ts, b.ts, c.ts and 4 more". */
export const someNames = ({ paths, count }: CommandFiles["changed"]) => {
  const named = paths.slice(0, MOST_NAMED);
  const more = count - named.length;
  return `${named.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
};

const agentOf = (step: Step) =>
  step.kind === "agent" || step.kind === "review" ? agentNames[step.agent] : null;

const waitedFor = (step: Step) => {
  if (step.kind === "agent") return agentNames[step.agent];
  if (step.kind === "question") return "your answer";
  return `the ${step.kind}`;
};

/** What a card says on which nothing has happened: what it waits for. */
export function waitingLine(progress: Progress, step: Step): string {
  if (progress.state !== "running") return "Did not run.";
  const missing = progress.workflow.steps.filter(
    ({ id }) =>
      step.after.includes(id) &&
      progress.steps.get(id)?.state !== "done" &&
      !progress.letThrough.has(id),
  );
  return missing.length === 0
    ? "Starts next"
    : `Waits for ${listed([...new Set(missing.map(waitedFor))])}`;
}

/** What a card says while its step works. */
export function workingLine(step: Step, { round }: StepView): string {
  if (step.kind === "check") return `Runs ${step.command}`;
  if (step.kind === "question") return step.question;
  const [first, again] = plainWorkingLines[step.kind];
  return round > 1 ? again : first;
}

const nextOf = (step: Step) => {
  if (step.kind === "review") return `${agentNames[step.agent]} reviews it`;
  if (step.kind === "check") return "a command checks it";
  if (step.kind === "question") return "you are asked";
  return `${agentNames[step.agent]} goes on`;
};

const waitsForAnswer = (step?: Step) =>
  asSentence(`Waiting for your answer: ${step?.name ?? "a question"}`);

const workOf = (step: Step) => {
  if (step.kind === "review") return `${agentNames[step.agent]} is reviewing the work.`;
  if (step.kind === "check") return `The command of “${step.name}” is running.`;
  if (step.kind === "question") return waitsForAnswer(step);
  return asSentence(`${agentNames[step.agent]} is working on “${step.name}”`);
};

/** Why the work is on its way back, as long as the step it went back to is at work. */
function backAgain(progress: Progress, working: readonly Step[]): string | null {
  const { sentBack, timesBack } = progress;
  const step = working.find(({ id }) => id === sentBack?.to);
  if (!sentBack || !step) return null;
  const who = agentOf(step) ?? "The command";
  const { from, loop } = sentBack;
  if (loop === null) return `You sent it back. ${who} works on it again.`;
  const sender = stepOf(progress, from);
  const why = sender?.kind === "check" ? `“${sender.name}” failed.` : "The review sent it back.";
  const round = (timesBack.get(loop) ?? 0) + 1;
  return `${why} ${who} works on it again, round ${round} of ${loop.max + 1}.`;
}

function runningNow(progress: Progress): string {
  const { steps } = progress.workflow;
  const working = steps.filter(({ id }) => progress.steps.get(id)?.state === "working");
  const [first] = working;
  if (!first) return "The next step starts.";
  const again = backAgain(progress, working);
  if (again !== null) return again;
  if (working.length > 1) {
    const agents = [...new Set(working.map((step) => agentOf(step) ?? "a command"))];
    const who = agents.length > 1 ? `${listed(agents)} work` : `${agents[0]} works`;
    return agents.length > 1
      ? `${who} at the same time.`
      : `${who} on ${working.length} steps at the same time.`;
  }
  const next = steps.find(
    ({ id, after }) => after.includes(first.id) && progress.steps.get(id)?.state === "waiting",
  );
  return next ? `${workOf(first)} Next, ${nextOf(next)}.` : workOf(first);
}

function askingNow(progress: Progress, [request, ...more]: readonly OpenRequest[]): string {
  if (!request) return "";
  if (more.length > 0) return `${more.length + 1} things wait for you.`;
  const step = stepOf(progress, request.stepId);
  if (request.kind === "question") return waitsForAnswer(step);
  const who = (step && agentOf(step)) ?? "An agent";
  return request.kind === "permission"
    ? `${who} asks for your permission.`
    : `${who} asks you something.`;
}

/**
 * The line of a review that approved. This is the one place that says what comes first: that not
 * everything was checked, then that no command ran. A review that nobody asked for `notChecked` is
 * from an older version, and its card keeps the words it had.
 */
export function approvedLine(
  result: string,
  { notChecked, isProved }: { readonly notChecked?: readonly string[]; readonly isProved: boolean },
): string {
  const noCommand = "Approved, no command checked it";
  if (!isProved && notChecked === undefined) return noCommand;
  const isAll = notChecked === undefined || notChecked.length === 0;
  if (isAll && isProved) return /^approved/i.test(result) ? result : `Approved: ${result}`;
  const says = isAll ? noCommand : "Approved, but not everything was checked";
  const words = result.replace(/^approved(?:[.,:;!]\s*|$)/i, "");
  return words === "" ? says : `${says}: ${words}`;
}

function proofNow({ workflow, steps }: Progress, { passed, counts }: Proof): string {
  const proofs = workflow.steps.filter(({ id }) => counts.has(id));
  const passedHere = [...passed.keys()].some((id) => steps.get(id)?.reused === false);
  if (proofs.length === 0 && passedHere) return "No command checked the last change.";
  if (proofs.length === 0) return "No command proved it.";
  return `${listed(proofs.map(({ name }) => `“${name}”`))} passed.`;
}

function finishedNow(progress: Progress, proof: Proof): string {
  const isOpen = [...progress.steps.values()].some(({ notChecked }) => notChecked !== undefined);
  return `Finished. ${isOpen ? `${notAllChecked} ` : ""}${proofNow(progress, proof)}`;
}

/** "1 minute", or "60 minutes". */
export const inMinutes = (minutes: number) => (minutes === 1 ? "1 minute" : `${minutes} minutes`);

/** How a sentence begins about a run that the app ended, because its schedule allows no more. */
export const afterLimit = (minutes: number) => `After ${inMinutes(minutes)} of work`;

/** What a run says that was ended while its log could not be read. */
export const nobodyKnows = "Its log cannot be read, so nobody knows how far it came.";

/** The one sentence at the top of the drawing: what is happening, or what it waits for. */
export function nowSentence(progress: Progress, proof: Proof): string {
  if (progress.state !== "running" && progress.endingAnswer !== null) {
    return asSentence(`Ended, because you chose “${progress.endingAnswer}”`);
  }
  if (progress.state === "ended") return "You ended this run.";
  if (progress.state === "done") return finishedNow(progress, proof);
  if (progress.pause) {
    const { stepId, why, text } = progress.pause;
    const step = stepId === null ? undefined : stepOf(progress, stepId);
    return why === "youStopped" && step ? youStopped(step.name) : text;
  }
  if (progress.requests.length > 0) return askingNow(progress, progress.requests);
  return runningNow(progress);
}
