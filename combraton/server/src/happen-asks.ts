// What waits for the person in a run, and what they answered.
import { asSentence, givesUp, isChatCard, type Step, stepsAfter } from "@combraton/drawing";
import type { OpenRequest } from "@combraton/drawing/views";
import { answerAt, type RunEvent } from "@combraton/runner";

import { permissionOf } from "./permissions-view.ts";
import { change, type Progress, stepOf } from "./progress.ts";

type EventOf<Type extends RunEvent["type"]> = Extract<RunEvent, { readonly type: Type }>;

/** Takes requests away that nobody waits for any more. */
export const closeRequests = (progress: Progress, isGone: (request: OpenRequest) => boolean) => {
  progress.requests = progress.requests.filter((request) => !isGone(request));
};

/** Something waits for the person at a step. */
export function ask(progress: Progress, request: OpenRequest, at: string) {
  closeRequests(progress, ({ requestId }) => requestId === request.requestId);
  progress.requests = [...progress.requests, request];
  const startedAt = progress.steps.get(request.stepId)?.startedAt ?? at;
  change(progress, request.stepId, { state: "needsYou", line: request.title, startedAt });
}

/** The step works on when nothing of it is open any more. */
export function stopAsking(progress: Progress, requestId: string) {
  // A yes by the app itself did not arrive when its request is asked or closed after it.
  progress.allowedByItself = progress.allowedByItself.filter((yes) => yes.requestId !== requestId);
  const request = progress.requests.find((open) => open.requestId === requestId);
  if (!request) return;
  closeRequests(progress, (open) => open === request);
  const next = progress.requests.find(({ stepId }) => stepId === request.stepId);
  change(progress, request.stepId, next ? { line: next.title } : { state: "working", line: "" });
}

/** An agent asks for a permission. */
export function askPermission(progress: Progress, event: EventOf<"permissionAsked">, at: string) {
  stopAsking(progress, event.requestId);
  ask(progress, permissionOf(event), at);
}

/** The app said yes in the place of the person. */
export function allowedByItself(progress: Progress, event: EventOf<"allowedByItself">, at: string) {
  const { requestId, stepId } = event;
  const { command, folder } = event.wholeCommand;
  stopAsking(progress, requestId);
  const yes = { requestId, stepId, command, folder, at };
  progress.allowedByItself = [...progress.allowedByItself, yes];
}

// Nobody works on the chat that the work began in, so nothing goes back to it. When a review sent the
// work back to that step, an agent of the run did it anew.
const isInChat = ({ fromChat, steps }: Progress, step: Step) =>
  isChatCard(step) || (fromChat.has(step.id) && steps.get(step.id)?.reused === true);

/** The drawing asks the person. */
export function asked(progress: Progress, { requestId, stepId }: EventOf<"asked">, at: string) {
  const step = stepOf(progress, stepId);
  if (step?.kind !== "question") return;
  const { question: title, answers } = step;
  // Where nothing comes after the question, nobody would read other words.
  const canSay = stepsAfter(progress.workflow, stepId).size > 0;
  const canSendBack = progress.workflow.steps.some(
    (one) =>
      one.kind === "agent" &&
      !isInChat(progress, one) &&
      stepsAfter(progress.workflow, one.id).has(stepId),
  );
  const request = { requestId, stepId, title, answers, canSendBack, ...(canSay && { canSay }) };
  ask(progress, { kind: "question", ...request }, at);
}

/** The person answered a question of the drawing. */
export function answered(progress: Progress, event: EventOf<"answered">, at: string) {
  const { requestId, stepId, answer } = event;
  closeRequests(progress, (open) => open.requestId === requestId);
  const step = stepOf(progress, stepId);
  if (answer.kind === "sendBack") {
    return change(progress, stepId, { state: "waiting", line: "You sent it back.", endedAt: null });
  }
  const words = answerAt(step, answer);
  if (step?.kind !== "question" || words === undefined) return;
  const isChoice = answer.kind === "choose";
  if (isChoice && givesUp(step.answers, step.answers[answer.index])) progress.endingAnswer = words;
  const line = asSentence(`You ${isChoice ? "chose" : "said"} "${words}"`);
  change(progress, stepId, { state: "done", line, endedAt: at });
}

const longestDetail = 300;

/** What the person said to a permission, for the list of what they answered. */
export function permissionAnswered(progress: Progress, event: EventOf<"permissionAnswered">) {
  const { requestId, allowed, forRun } = event;
  const request = progress.requests.find((open) => open.requestId === requestId);
  stopAsking(progress, requestId);
  if (request?.kind !== "permission" || allowed === null) return;
  const { stepId, title, detail: all } = request;
  const detail = all.length > longestDetail ? `${all.slice(0, longestDetail)}…` : all;
  const answer = !allowed ? "Not allowed" : forRun ? "Allowed for this run" : "Allowed once";
  const about = { requestId, stepId, title, ...(detail !== "" && { detail }) };
  progress.answered = [...progress.answered, { ...about, answer }];
}

/** The question of an agent was answered, or is no longer asked. */
export function agentAnswered(progress: Progress, event: EventOf<"agentAnswered">) {
  const { requestId, answer } = event;
  const request = progress.requests.find((open) => open.requestId === requestId);
  stopAsking(progress, requestId);
  if (request === undefined || answer === undefined) return;
  const { stepId, title } = request;
  progress.answered = [...progress.answered, { requestId, stepId, title, answer }];
}
