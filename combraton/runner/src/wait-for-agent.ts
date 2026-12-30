import { Trouble } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { emptyEnd } from "./answer.ts";
import { appClosedSaid } from "./app-closed.ts";
import { placeOf, type Shared } from "./at-work.ts";
import type { RunnerError } from "./errors.ts";
import { readHistory } from "./history.ts";
import { allowByItself } from "./permissions.ts";
import type { NumberedRunEvent, RunEvent } from "./run-events.ts";
import { RunLog } from "./run-log.ts";
import type { RunInput } from "./runs.ts";
import { type AgentRequest, type StepEnd, type StepHandle, StepRunner } from "./slot.ts";

const isTrouble = Schema.is(Trouble);

/** The trouble that the person sees for an error of the runner. */
export const troubleOf = ({ why }: RunnerError): Trouble => (isTrouble(why) ? why : "agentFailed");

const closed = (
  requestId: string,
  { kind }: { readonly kind: string },
  answer?: string,
): RunEvent =>
  kind === "permissionAsked"
    ? { type: "permissionAnswered", requestId, allowed: null }
    : { type: "agentAnswered", requestId, ...(answer === undefined ? {} : { answer }) };

// An older version saved a question without its answers. The person needs them to answer it.
const hasNewAnswers = (request: AgentRequest, events: readonly NumberedRunEvent[]) => {
  if (request.kind !== "question" || request.answers === undefined) return false;
  const asked = events
    .flatMap(({ event }) => (event.type === "agentAsked" ? [event] : []))
    .findLast(({ requestId }) => requestId === request.requestId);
  return asked !== undefined && asked.answers === undefined;
};

/** The step that an agent works in. */
interface Place {
  readonly input: RunInput;
  readonly step: { readonly id: string };
  readonly shared: Shared;
}

const saveRequest = ({ input, step, shared }: Place, handle: StepHandle) => {
  const save = Effect.fnUntraced(function* (request: AgentRequest) {
    const { requestId } = request;
    const { runId } = input;
    const log = yield* RunLog;
    // After a restart the runner names the open ones again.
    const events = yield* log.read(runId);
    const known = readHistory(input, events).openRequests.get(requestId);
    const closedThen = appClosedSaid(events, step.id, shared);
    const about = { requestId, stepId: step.id, chatId: handle.chatId, ...closedThen };
    if (request.kind === "gone") {
      if (known === undefined) return;
      return yield* log.append(runId, [closed(requestId, known, request.answer)]);
    }
    if (known !== undefined && !hasNewAnswers(request, events)) return;
    if (request.kind === "question") {
      const { kind: _kind, ...what } = request;
      return yield* log.append(runId, [{ type: "agentAsked", ...what, ...about }]);
    }
    const { kind: _kind, ...what } = request;
    const asked = { type: "permissionAsked", ...what, ...about } as const;
    if (yield* allowByItself(shared, runId, handle, asked)) return;
    yield* log.append(runId, [asked]);
  });
  // Only these can be answered by the app, so nothing else has to wait for an answer before it.
  const canBeAllowed = (request: AgentRequest) =>
    request.kind === "permission" && request.wholeCommand !== undefined;
  return (request: AgentRequest) =>
    canBeAllowed(request) ? shared.answers(input.runId)(save(request)) : save(request);
};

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
export const waitForAgent = Effect.fn("waitForAgent")(function* (place: Place, handle: StepHandle) {
  const { input, step, shared } = place;
  const { runId } = input;
  const name = placeOf(runId, step.id);
  const runner = yield* StepRunner;
  const log = yield* RunLog;
  const asking = yield* runner.requests(handle).pipe(
    Stream.runForEach(saveRequest(place, handle)),
    Effect.catch((error) => Effect.logWarning("What an agent asks could not be read", error)),
    Effect.forkChild,
  );
  shared.agents.set(name, handle);
  const end: StepEnd = yield* runner
    .waitForStep(handle)
    .pipe(
      Effect.catch(giveUp(handle)),
      Effect.ensuring(Effect.sync(() => shared.agents.delete(name))),
      Effect.ensuring(Fiber.interrupt(asking)),
    );
  const { openRequests } = readHistory(input, yield* log.read(runId));
  const left = [...openRequests].filter(([, request]) => request.stepId === step.id);
  yield* log.append(
    runId,
    left.map(([requestId, request]) => closed(requestId, request)),
  );
  return end;
});
