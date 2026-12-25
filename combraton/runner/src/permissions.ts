// What the person allowed for a whole run. It is read from the events of that run alone, so it is the
// same after a restart, and neither another run nor a second path has it.
import * as Effect from "effect/Effect";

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

/** The same command in the same folder, sign by sign. One space more is another command. */
export const isSameCommand = (one: WholeCommand, other: WholeCommand): boolean =>
  one.command === other.command && one.folder === other.folder;

/** What is allowed in this run now, each command once, the oldest first. Nothing after its end. */
export function allowedForRun(events: readonly NumberedRunEvent[]): readonly AllowedForRun[] {
  const asked = new Map<string, Asked>();
  let allowed: readonly AllowedForRun[] = [];
  for (const { event } of events) {
    if (event.type === "permissionAsked") asked.set(event.requestId, event);
    if (event.type === "finished" || event.type === "ended") return [];
    if (event.type === "permissionTakenBack") {
      allowed = allowed.filter(({ requestId }) => requestId !== event.requestId);
    }
    if (event.type !== "permissionAnswered" || event.allowed !== true || !event.forRun) continue;
    const { requestId, stepId, wholeCommand } = asked.get(event.requestId) ?? {};
    if (requestId === undefined || stepId === undefined || wholeCommand === undefined) continue;
    if (allowed.some((one) => isSameCommand(one.wholeCommand, wholeCommand))) continue;
    allowed = [...allowed, { requestId, stepId, wholeCommand }];
  }
  return allowed;
}

/**
 * Says yes in the person's place, if they allowed exactly this command for this run. `false` means
 * that they did not. The yes is saved before it is given, so that none is ever unseen. When it does
 * not reach the agent, the person is asked.
 */
export const allowByItself = Effect.fn("allowByItself")(function* (
  runId: string,
  step: StepHandle,
  asked: Asked,
) {
  const { requestId, stepId, wholeCommand } = asked;
  if (wholeCommand === undefined) return false;
  const log = yield* RunLog;
  const allowed = allowedForRun(yield* log.read(runId)).find((one) =>
    isSameCommand(one.wholeCommand, wholeCommand),
  );
  if (allowed === undefined) return false;
  const because = allowed.requestId;
  const yes = { type: "allowedByItself", requestId, stepId, wholeCommand, because } as const;
  // Not saved means that the run is over, and then nobody says yes any more.
  if (!(yield* log.append(runId, [yes]))) return false;
  yield* (yield* StepRunner)
    .answerRequest({ step, requestId, allowed: true })
    .pipe(
      Effect.catch((error) =>
        Effect.logWarning("An agent did not get a yes that was allowed", error).pipe(
          Effect.andThen(log.append(runId, [asked])),
        ),
      ),
    );
  return true;
}, Effect.uninterruptible);
