// What the person allowed for a whole run. It is read from the events of that run alone, so it is the
// same after a restart, and neither another run nor a second path has it.
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import { agentAtWork, placeOf, type Shared } from "./at-work.ts";
import { RunnerError } from "./errors.ts";
import type { NumberedRunEvent, RunEvent } from "./run-events.ts";
import { RunLog } from "./run-log.ts";
import { type StepHandle, StepRunner, type WholeCommand } from "./slot.ts";

type Asked = Extract<RunEvent, { readonly type: "permissionAsked" }>;

/** A command that the person allowed for the run, and the request in which they did. */
export interface AllowedForRun {
  readonly requestId: string;
  readonly stepId: string;
  readonly wholeCommand: WholeCommand;
}

/** Whether two commands read the same to the person, sign by sign, in the same folder. */
export const looksTheSame = (
  one: Pick<WholeCommand, "command" | "folder">,
  other: Pick<WholeCommand, "command" | "folder">,
): boolean => one.command === other.command && one.folder === other.folder;

/**
 * Whether a yes to one is a yes to the other. One space more is another command, and so is a command
 * that comes with a reason when the other had none. An agent words each reason anew, so it is not read.
 */
export const isSameCommand = (one: WholeCommand, other: WholeCommand): boolean =>
  looksTheSame(one, other) && one.hasReason === other.hasReason;

/**
 * What is allowed in this run now, the oldest first. All of it ends with the run, also when the
 * person goes on after that. A command that was allowed with a reason and without one is here twice,
 * and taking back one takes back both.
 */
export function allowedForRun(events: readonly NumberedRunEvent[]): readonly AllowedForRun[] {
  const asked = new Map<string, Asked>();
  let allowed: readonly AllowedForRun[] = [];
  for (const { event } of events) {
    if (event.type === "permissionAsked") asked.set(event.requestId, event);
    if (event.type === "finished" || event.type === "ended") allowed = [];
    if (event.type === "permissionTakenBack") {
      const back = allowed.find(({ requestId }) => requestId === event.requestId)?.wholeCommand;
      allowed = allowed.filter((one) => !back || !looksTheSame(one.wholeCommand, back));
    }
    if (event.type !== "permissionAnswered" || event.allowed !== true || !event.forRun) continue;
    const { requestId, stepId, wholeCommand } = asked.get(event.requestId) ?? {};
    if (requestId === undefined || stepId === undefined || wholeCommand === undefined) continue;
    if (allowed.some((one) => isSameCommand(one.wholeCommand, wholeCommand))) continue;
    allowed = [...allowed, { requestId, stepId, wholeCommand }];
  }
  return allowed;
}

/** How long an answer may take to reach an agent. */
const LONGEST = "10 seconds";

/**
 * Gives an answer to an agent: a yes, a no, or words. One that did not arrive after a while fails, so
 * that nobody hangs.
 */
export const handOver = Effect.fn("handOver")(function* (
  to: { readonly step: StepHandle; readonly requestId: string } & (
    | { readonly allowed: boolean }
    | { readonly answer: string }
  ),
) {
  const runner = yield* StepRunner;
  const message = "The answer did not reach the agent. Try it once more.";
  yield* ("answer" in to ? runner.answerQuestion(to) : runner.answerRequest(to)).pipe(
    Effect.timeoutOrElse({
      duration: LONGEST,
      orElse: () => Effect.fail(new RunnerError({ why: "failed", message })),
    }),
  );
});

/** Saves a yes in the person's place. `false` means that they did not allow this, or not any more. */
const saveYes = Effect.fnUntraced(function* (runId: string, asked: Asked) {
  const { requestId, stepId, wholeCommand } = asked;
  if (wholeCommand === undefined) return false;
  const log = yield* RunLog;
  const allowed = allowedForRun(yield* log.read(runId)).find((one) =>
    isSameCommand(one.wholeCommand, wholeCommand),
  );
  if (allowed === undefined) return false;
  const because = allowed.requestId;
  // Not saved means that the run is over, and then nobody says yes any more.
  return yield* log.append(runId, [
    { type: "allowedByItself", requestId, stepId, wholeCommand, because },
  ]);
});

const append = Effect.fnUntraced(function* (runId: string, event: RunEvent) {
  yield* (yield* RunLog).append(runId, [event]);
});

/** Its step may have ended meanwhile, and then nobody waits for an answer. */
const askThePerson = Effect.fnUntraced(function* (runId: string, step: StepHandle, asked: Asked) {
  const now = agentAtWork(runId, asked.stepId, yield* (yield* RunLog).read(runId));
  if (now?.key === step.key) yield* append(runId, asked);
});

/**
 * Says yes in the person's place, if they allowed exactly this command for this run. `false` means
 * that the person must be asked. The yes is saved before it goes on its way, so that none is ever
 * unseen. When it does not arrive, the person is asked. The caller is in the row of `answers`.
 */
export const allowByItself = Effect.fn("allowByItself")(function* (
  { stops, decisions, background }: Shared,
  runId: string,
  step: StepHandle,
  asked: Asked,
) {
  const inTurn = decisions(runId);
  const stopped = stops.get(placeOf(runId, asked.stepId));
  // For a step that the person has stopped, nobody says yes in their place.
  if (stopped === undefined || (yield* Deferred.isDone(stopped))) return false;
  if (!(yield* inTurn(saveYes(runId, asked)))) return false;
  const { requestId } = asked;
  yield* handOver({ step, requestId, allowed: true }).pipe(
    // The person answered in the chat before it came. So nobody waits, and this yes did not count.
    Effect.catchIf(
      ({ why }) => why === "notNow" || why === "notFound",
      () => inTurn(append(runId, { type: "permissionAnswered", requestId, allowed: null })),
    ),
    // Also after a mistake in our own code, because the agent would wait and nobody would know.
    Effect.catchCause((cause) =>
      Effect.logWarning("An agent did not get a yes that was allowed", cause).pipe(
        Effect.andThen(inTurn(askThePerson(runId, step, asked))),
      ),
    ),
    Effect.catch((error) => Effect.logError("A request of an agent was lost", error)),
    Effect.forkIn(background),
  );
  return true;
}, Effect.uninterruptible);
