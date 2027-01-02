// Whether the app was closed while an agent was at work, so that nobody takes that time for work.
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";

import { stepsAtWork } from "./at-work.ts";
import type { NumberedRunEvent } from "./run-events.ts";

/** The app was closed at some moment after `from`, the last event before. It was open again at `until`. */
export const AppClosed = Schema.Struct({ from: Schema.String, until: Schema.String });
export type AppClosed = typeof AppClosed.Type;

const isStart = ({ event }: NumberedRunEvent, stepId: string) =>
  (event.type === "stepStarted" ||
    event.type === "stepStarting" ||
    event.type === "agentRestarted") &&
  event.stepId === stepId;

/** When the app was closed since the agent of this step began, or `null` when it was open all the time. */
function closedSince(
  events: readonly NumberedRunEvent[],
  stepId: string,
  openedAt: DateTime.Utc,
): AppClosed | null {
  const opened = DateTime.toEpochMillis(openedAt);
  const isBefore = ({ at }: NumberedRunEvent) => Date.parse(at) < opened;
  const start = events.findLast((one) => isStart(one, stepId));
  const last = events.findLast(isBefore);
  if (!start || !last || !isBefore(start)) return null;
  return { from: last.at, until: DateTime.formatIso(openedAt) };
}

/**
 * What an event of this step says of that, from the events before it. `openedAt` is when this start of
 * the app began. It speaks for the other agents at work too: one that says nothing until the app is
 * closed again could not tell of this time any more. Of an agent that `isGone` it says only what is
 * true of that one, also that the app was open all the time.
 */
export function appClosedSaid(
  events: readonly NumberedRunEvent[],
  stepId: string,
  { openedAt, isGone = false }: { readonly openedAt: DateTime.Utc; readonly isGone?: boolean },
): { readonly appClosed?: AppClosed | null } {
  const others = isGone ? [] : stepsAtWork(events);
  for (const one of [stepId, ...others]) {
    const appClosed = closedSince(events, one, openedAt);
    if (appClosed !== null) return { appClosed };
  }
  return isGone ? { appClosed: null } : {};
}
