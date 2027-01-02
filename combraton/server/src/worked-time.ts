// How long the agents of a run worked, added up while its events are read.
import type { AppClosed, NumberedRunEvent, RunEvent } from "@combraton/runner";

import { change, type Progress } from "./progress.ts";

/**
 * The milliseconds between two saved times. One that cannot be read adds nothing: what is not a number
 * could not be saved, and not be sent to a page.
 */
export const passed = (from: string, to: string): number => {
  const milliseconds = Date.parse(to) - Date.parse(from);
  return milliseconds > 0 ? milliseconds : 0;
};

/** The step whose agent turns out to be gone. */
function lostAgent(event: RunEvent): string | null {
  if (event.type === "agentRestarted") return event.stepId;
  if (event.type === "stepStarting") return event.again ? event.stepId : null;
  return event.type === "stepEnded" && event.end.why === "restarted" ? event.stepId : null;
}

/** Adds up the time of a step until then. `goesOn` is since when it works from here on. */
function addUp(
  progress: Progress,
  stepId: string,
  { until, goesOn, isLess }: { until: string; goesOn: string | null; isLess: boolean },
) {
  const { milliseconds, since, atLeast } = progress.steps.get(stepId)?.worked ?? {
    milliseconds: 0,
    since: null,
  };
  progress.silences.delete(stepId);
  change(progress, stepId, {
    worked: {
      milliseconds: milliseconds + (since === null ? 0 : passed(since, until)),
      since: goesOn,
      ...((isLess || atLeast) && { atLeast: true }),
    },
  });
}

// Nobody knows how long after `from` the app was closed, so no agent that was at work then counts from
// there until it was open again. The next event that tells of the same time finds nothing left to do.
function leaveOut(progress: Progress, { from, until }: AppClosed) {
  for (const [stepId, { worked }] of progress.steps) {
    if (!worked?.since || Date.parse(worked.since) > Date.parse(from)) continue;
    addUp(progress, stepId, { until: from, goesOn: until, isLess: true });
  }
}

// Only for runs from before the runner said when the app was closed. Two agents can be lost together,
// one event after the other. The app was away in the longest silence before such an event.
function noteSilence({ steps, silences, lastAt }: Progress, at: string) {
  if (lastAt === null) return;
  const silence = { from: lastAt, milliseconds: passed(lastAt, at) };
  for (const [stepId, { worked }] of steps) {
    if (!worked?.since) continue;
    const before = silences.get(stepId);
    if (!before || silence.milliseconds > before.milliseconds) silences.set(stepId, silence);
  }
}

/** Until when an agent worked that is gone at this event, and whether it may have worked longer. */
function endOfLost(progress: Progress, stepId: string, { at, event }: NumberedRunEvent) {
  const closed = "appClosed" in event ? event.appClosed : undefined;
  // The app was open and saw it.
  if (closed === null) return { until: at, isLess: false };
  if (closed === undefined)
    return { until: progress.silences.get(stepId)?.from ?? at, isLess: true };
  // It was not there any more when the app was open again.
  return { until: progress.steps.get(stepId)?.worked?.since ?? at, isLess: true };
}

/**
 * Has to be told of each event after it was taken in: adds up how long each agent worked, over all its
 * rounds. While a step waits for the person its time stands still, as that of a schedule does. When
 * the app was closed meanwhile, it counts up to the last event before that, and on from its next start.
 */
export function noteWorked(progress: Progress, numbered: NumberedRunEvent): void {
  const { at, event } = numbered;
  const lost = lostAgent(event);
  const closed = "appClosed" in event ? event.appClosed : undefined;
  if (closed) leaveOut(progress, closed);
  if (lost !== null && closed === undefined) noteSilence(progress, at);
  progress.lastAt = at;
  for (const { id, kind } of progress.workflow.steps) {
    const step = progress.steps.get(id);
    if (!step || step.reused || (kind !== "agent" && kind !== "review")) continue;
    const isCounting = step.worked != null && step.worked.since !== null;
    const isAtWork = step.state === "working";
    const isLost = id === lost && isCounting;
    if (!isLost && isAtWork === isCounting) continue;
    const end = isLost ? endOfLost(progress, id, numbered) : { until: at, isLess: false };
    addUp(progress, id, { ...end, goesOn: isAtWork ? at : null });
  }
}

/** The run is over without an event of its end, so its agents count up to the last one that there is. */
export function stopCounting(progress: Progress): void {
  for (const [stepId, { worked }] of progress.steps) {
    if (!worked?.since) continue;
    addUp(progress, stepId, { until: progress.lastAt ?? worked.since, goesOn: null, isLess: true });
  }
}
