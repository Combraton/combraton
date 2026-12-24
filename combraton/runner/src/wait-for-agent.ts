import { Trouble } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { emptyEnd } from "./answer.ts";
import type { RunnerError } from "./errors.ts";
import { readHistory } from "./history.ts";
import type { RunEvent } from "./run-events.ts";
import { RunLog } from "./run-log.ts";
import type { RunInput } from "./runs.ts";
import { type AgentRequest, type StepEnd, type StepHandle, StepRunner } from "./slot.ts";

const isTrouble = Schema.is(Trouble);

/** The trouble that the person sees for an error of the runner. */
export const troubleOf = ({ why }: RunnerError): Trouble => (isTrouble(why) ? why : "agentFailed");

const closed = (requestId: string, { kind }: { readonly kind: string }): RunEvent =>
  kind === "permissionAsked"
    ? { type: "permissionAnswered", requestId, allowed: null }
    : { type: "agentAnswered", requestId };

const saveRequest = (input: RunInput, stepId: string, chatId: string) =>
  Effect.fnUntraced(function* (request: AgentRequest) {
    const { requestId } = request;
    const { runId } = input;
    const log = yield* RunLog;
    // After a restart the runner names the open ones again.
    const known = readHistory(input, yield* log.read(runId)).openRequests.get(requestId);
    const about = { requestId, stepId, chatId };
    if (request.kind === "gone") {
      return known === undefined ? undefined : yield* log.append(runId, [closed(requestId, known)]);
    }
    if (known !== undefined) return;
    const { title } = request;
    yield* log.append(runId, [
      request.kind === "permission"
        ? { type: "permissionAsked", ...about, title, detail: request.detail }
        : { type: "agentAsked", ...about, title },
    ]);
  });

/** What an error while waiting makes of the step. Its agent must not work on beside a next one. */
const giveUp = (handle: StepHandle) =>
  Effect.fnUntraced(function* (error: RunnerError) {
    yield* Effect.ignore((yield* StepRunner).stopStep(handle));
    return {
      ...emptyEnd,
      outcome: "failed",
      why: troubleOf(error),
      reason: error.message,
    } satisfies StepEnd;
  });

/** Waits for an agent and shows meanwhile what it asks. An error of the runner is an end too. */
export const waitForAgent = Effect.fn("waitForAgent")(function* (
  input: RunInput,
  stepId: string,
  handle: StepHandle,
) {
  const { runId } = input;
  const runner = yield* StepRunner;
  const log = yield* RunLog;
  const asking = yield* runner.requests(handle).pipe(
    Stream.runForEach(saveRequest(input, stepId, handle.chatId)),
    Effect.catch((error) => Effect.logWarning("What an agent asks could not be read", error)),
    Effect.forkChild,
  );
  const end: StepEnd = yield* runner
    .waitForStep(handle)
    .pipe(Effect.catch(giveUp(handle)), Effect.ensuring(Fiber.interrupt(asking)));
  const { openRequests } = readHistory(input, yield* log.read(runId));
  const left = [...openRequests].filter(([, request]) => request.stepId === stepId);
  yield* log.append(
    runId,
    left.map(([requestId, request]) => closed(requestId, request)),
  );
  return end;
});
