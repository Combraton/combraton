// What each event of a run changes.
import {
  asSentence,
  isChatCard,
  type Loop,
  stepsAfter,
  stoppedHalfway,
  givesUp,
} from "@combraton/drawing";
import type { OpenRequest, Pause } from "@combraton/drawing/views";
import type { NumberedRunEvent, RunEvent } from "@combraton/runner";

import { checkLine } from "./check-line.ts";
import {
  change,
  countFromStart,
  forgetVerdict,
  goBack,
  type Progress,
  stepOf,
} from "./progress.ts";
import { fileNames } from "./words.ts";

type EventOf<Type extends RunEvent["type"]> = Extract<RunEvent, { readonly type: Type }>;

const closeRequests = (progress: Progress, isGone: (request: OpenRequest) => boolean) => {
  progress.requests = progress.requests.filter((request) => !isGone(request));
};

function ask(progress: Progress, request: OpenRequest, at: string) {
  closeRequests(progress, ({ requestId }) => requestId === request.requestId);
  progress.requests = [...progress.requests, request];
  const startedAt = progress.steps.get(request.stepId)?.startedAt ?? at;
  change(progress, request.stepId, { state: "needsYou", line: request.title, startedAt });
}

// The step works on when nothing of it is open any more.
function stopAsking(progress: Progress, requestId: string) {
  const request = progress.requests.find((open) => open.requestId === requestId);
  if (!request) return;
  closeRequests(progress, (open) => open === request);
  const next = progress.requests.find(({ stepId }) => stepId === request.stepId);
  change(progress, request.stepId, next ? { line: next.title } : { state: "working", line: "" });
}

function askPermission(progress: Progress, event: EventOf<"permissionAsked">, at: string) {
  const { type: _type, wholeCommand, ...request } = event;
  // A yes by the app itself did not arrive when its request is asked after it.
  progress.allowedByItself = progress.allowedByItself.filter(
    ({ requestId }) => requestId !== request.requestId,
  );
  const canAllowForRun = wholeCommand === undefined ? {} : { canAllowForRun: true };
  ask(progress, { kind: "permission", ...request, ...canAllowForRun }, at);
}

function allowedByItself(progress: Progress, event: EventOf<"allowedByItself">, at: string) {
  const { requestId, stepId, wholeCommand } = event;
  const yes = { requestId, stepId, command: wholeCommand.command, at };
  progress.allowedByItself = [...progress.allowedByItself, yes];
  stopAsking(progress, requestId);
}

function stepStarted(progress: Progress, event: EventOf<"stepStarted">, at: string) {
  const { stepId, round, chatId } = event;
  const before = progress.steps.get(stepId);
  // The same round again is the same start, told a second time.
  const isSame = before?.round === round && before.startedAt !== null;
  forgetVerdict(progress, stepId);
  change(progress, stepId, {
    state: "working",
    line: "",
    round,
    chatId: chatId ?? before?.chatId ?? null,
    startedAt: isSame ? before.startedAt : at,
    endedAt: null,
    proved: false,
    warning: isSame ? before.warning : null,
    reused: false,
  });
  const isCheck = stepOf(progress, stepId)?.kind === "check";
  if (isCheck && (isSame || progress.cutOff.has(stepId))) {
    const again = "The app was stopped while this command ran, and it was started again.";
    warn(progress, stepId, again);
  }
}

const addCost = (before: number | null, more: number | null) =>
  more === null ? before : (before ?? 0) + more;

function stepEnded(progress: Progress, { stepId, end }: EventOf<"stepEnded">, at: string) {
  const step = stepOf(progress, stepId);
  const before = progress.steps.get(stepId);
  if (!step || !before) return;
  closeRequests(progress, (request) => request.stepId === stepId);
  const cost = addCost(before.cost, end.cost);
  // How these two end is told by `checkEnded` and `answered`.
  const isTold = step.kind === "question" || (step.kind === "check" && before.endedAt !== null);
  if (isTold) return change(progress, stepId, { cost });
  progress.lastWords.set(stepId, end.mustChange ?? (end.said || end.result));
  if (end.outcome === "stopped") {
    return change(progress, stepId, { state: "stopped", line: "Stopped.", endedAt: at, cost });
  }
  if (end.outcome === "failed") {
    const line = end.reason ?? "It ended without a result.";
    return change(progress, stepId, { state: "failed", line, endedAt: at, cost });
  }
  if (end.verdict === "sendBack") {
    progress.complaints.add(stepId);
    // Without a loop nothing follows from it: the review did its work and the run goes on.
    const goesBack = progress.workflow.loops.some(({ from }) => from === stepId);
    const line = `Not approved: ${end.result}`;
    return change(progress, stepId, {
      state: goesBack ? "failed" : "done",
      line,
      endedAt: at,
      cost,
    });
  }
  if (step.kind === "review") progress.approved.set(stepId, end.result);
  change(progress, stepId, { state: "done", line: end.result, endedAt: at, cost });
}

function checkEnded(progress: Progress, event: EventOf<"checkEnded">, at: string) {
  const { stepId, exitCode, output } = event;
  if (!progress.steps.has(stepId)) return;
  const proved = exitCode === 0;
  progress.outputs.set(stepId, output);
  progress.exitCodes.set(stepId, exitCode);
  if (!proved) progress.complaints.add(stepId);
  change(progress, stepId, {
    state: proved ? "done" : "failed",
    line: checkLine(exitCode, output),
    proved,
    endedAt: at,
  });
}

function asked(progress: Progress, { requestId, stepId }: EventOf<"asked">, at: string) {
  const step = stepOf(progress, stepId);
  if (step?.kind !== "question") return;
  const { question: title, answers } = step;
  // Nobody works on the chat that the work began in, so nothing goes back to it.
  const canSendBack = progress.workflow.steps.some(
    (one) =>
      stepsAfter(progress.workflow, one.id).has(stepId) && one.kind === "agent" && !isChatCard(one),
  );
  ask(progress, { kind: "question", requestId, stepId, title, answers, canSendBack }, at);
}

function answered(progress: Progress, event: EventOf<"answered">, at: string) {
  const { requestId, stepId, answer } = event;
  closeRequests(progress, (open) => open.requestId === requestId);
  const step = stepOf(progress, stepId);
  if (answer.kind === "sendBack") {
    return change(progress, stepId, { state: "waiting", line: "You sent it back.", endedAt: null });
  }
  const chosen =
    answer.kind === "choose" && step?.kind === "question" ? step.answers[answer.index] : undefined;
  if (step?.kind !== "question" || !chosen) return;
  if (givesUp(step.answers, chosen)) progress.endingAnswer = chosen.say;
  const line = asSentence(`You chose "${chosen.say}"`);
  change(progress, stepId, { state: "done", line, endedAt: at });
}

function sentBack(progress: Progress, { from, to, personSays }: EventOf<"sentBack">) {
  goBack(progress, to, from);
  const byPerson = personSays !== undefined;
  const isIt = (loop: Loop) => loop.from === from && loop.backTo === to;
  const loop = byPerson ? null : (progress.workflow.loops.find(isIt) ?? null);
  progress.sentBack = { from, to, loop };
  if (byPerson) countFromStart(progress);
  if (loop) progress.timesBack.set(loop, (progress.timesBack.get(loop) ?? 0) + 1);
}

/** What the two ends of a loop said last. A check has no words, and its output is shown already. */
function sidesOf(progress: Progress, stepId: string): NonNullable<Pause["sides"]> {
  const backTo = progress.workflow.loops.find(({ from }) => from === stepId)?.backTo;
  return [stepId, backTo].flatMap((id) => {
    const step = id === undefined ? undefined : stepOf(progress, id);
    const text = step && progress.lastWords.get(step.id)?.trim();
    if (!step || !text) return [];
    const title = id === stepId ? `"${step.name}" asks for this` : `"${step.name}" said last`;
    return [{ title, text }];
  });
}

function paused(progress: Progress, { stepId, why, text }: EventOf<"paused">, at: string) {
  const ofCommand = why === "checkFailed" || why === "loopLimit" ? stepId : null;
  const output = ofCommand === null ? null : (progress.outputs.get(ofCommand) ?? null);
  const exitCode = ofCommand === null ? null : (progress.exitCodes.get(ofCommand) ?? null);
  const sides = why === "loopLimit" && stepId !== null ? sidesOf(progress, stepId) : [];
  progress.pause = {
    stepId,
    why,
    text,
    output,
    exitCode,
    ...(sides.length === 0 ? {} : { sides }),
  };
  const state = stepId === null ? undefined : progress.steps.get(stepId)?.state;
  if (stepId === null || state === "done") return;
  closeRequests(progress, (request) => request.stepId === stepId);
  if (why === "restarted" && stepOf(progress, stepId)?.kind === "check") {
    progress.cutOff.add(stepId);
    change(progress, stepId, { state: "stopped", line: "Stopped.", endedAt: at });
    warn(progress, stepId, text);
  } else if (stoppedHalfway(why)) {
    const line = why === "youStopped" ? "You stopped it." : text;
    change(progress, stepId, { state: "stopped", line, endedAt: at });
  } else if (state !== "failed") {
    change(progress, stepId, { state: "failed", line: text, endedAt: at });
  }
}

// The run goes on past a check that did not pass, or a review that did not approve.
function letThrough(progress: Progress, stepId: string) {
  progress.letThrough.add(stepId);
  if (progress.steps.get(stepId)?.state !== "stopped") return;
  change(progress, stepId, { line: "Stopped, and you went on without it." });
}

function continued(progress: Progress, { stepId, redo, note }: EventOf<"continued">) {
  progress.pause = null;
  if (redo) countFromStart(progress);
  if (stepId === null) return;
  // A check or a review that is to be mended with a note stays as it is: the step before it works.
  if (redo && note !== "" && progress.complaints.has(stepId)) return;
  if (redo) goBack(progress, stepId, null);
  else if (progress.complaints.has(stepId)) letThrough(progress, stepId);
  else if (progress.steps.get(stepId)?.state === "stopped") {
    change(progress, stepId, { state: "working", line: "", endedAt: null });
  }
}

function close(progress: Progress, state: "done" | "ended", at: string) {
  progress.state = state;
  progress.endedAt = at;
  progress.pause = null;
  progress.requests = [];
  for (const { stepId, state: was } of progress.steps.values()) {
    if (was !== "working" && was !== "needsYou") continue;
    change(progress, stepId, { state: "stopped", line: "Stopped.", endedAt: at });
  }
}

function warn(progress: Progress, stepId: string, sentence: string) {
  const before = progress.steps.get(stepId)?.warning;
  if (before?.includes(sentence)) return;
  change(progress, stepId, { warning: before ? `${before} ${sentence}` : sentence });
}

/** Takes in one more event. */
export function happen(progress: Progress, { at, event }: NumberedRunEvent): void {
  switch (event.type) {
    // For the runner alone.
    case "stepStarting":
    case "permissionTakenBack":
      return;
    case "stepStarted":
      return stepStarted(progress, event, at);
    case "stepEnded":
      return stepEnded(progress, event, at);
    case "checkEnded":
      return checkEnded(progress, event, at);
    case "asked":
      return asked(progress, event, at);
    case "answered":
      return answered(progress, event, at);
    case "permissionAsked":
      return askPermission(progress, event, at);
    case "agentAsked": {
      const { type: _type, ...request } = event;
      return ask(progress, { kind: "agentQuestion", ...request }, at);
    }
    case "permissionAnswered":
    case "agentAnswered":
      return stopAsking(progress, event.requestId);
    case "allowedByItself":
      return allowedByItself(progress, event, at);
    case "sentBack":
      return sentBack(progress, event);
    case "agentRestarted":
      change(progress, event.stepId, { chatId: event.chatId });
      return warn(progress, event.stepId, "The agent stopped halfway and was started again.");
    case "changesUndone": {
      const what = `What it changed was undone: ${fileNames(event.files)}.`;
      return warn(progress, event.stepId, `It may only read. ${what}`);
    }
    case "paused":
      return paused(progress, event, at);
    case "continued":
      return continued(progress, event);
    case "finished":
      return close(progress, "done", at);
    case "ended":
      return close(progress, "ended", at);
  }
}
