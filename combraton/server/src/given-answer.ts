// What the person answered, looked at before the runner gets it.
import { answerInWords } from "@combraton/drawing";
import type { OpenRequest, RequestAnswer } from "@combraton/drawing/views";

/** Own words that are the same as a ready answer are that answer, wherever they were written. */
export function readyOne(request: OpenRequest, answer: RequestAnswer): RequestAnswer {
  if (answer.kind !== "say" || request.kind === "permission") return answer;
  const index = answerInWords(request.answers ?? [], answer.text);
  return index === null ? answer : { kind: "choose", index };
}

/** Whether an answer is one of those that the request offers. */
export const fits = (request: OpenRequest, answer: RequestAnswer): boolean => {
  if (request.kind === "permission") {
    if (answer.kind === "allowForRun") return request.canAllowForRun === true;
    return answer.kind === "allow" || answer.kind === "refuse";
  }
  if (answer.kind === "say") return request.canSay === true && answer.text.trim() !== "";
  if (answer.kind === "sendBack") return request.kind === "question" && request.canSendBack;
  return answer.kind === "choose" && request.answers?.[answer.index] !== undefined;
};
