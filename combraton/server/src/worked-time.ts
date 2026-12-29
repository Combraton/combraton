// How long the agents of a run worked, added up while its events are read.
import type { NumberedRunEvent, RunEvent } from "@combraton/runner";

import { change, type Progress } from "./progress.ts";

// A time that cannot be read adds nothing: what is not a number could not be saved.
const passed = (from: string, to: string): number => {
  const milliseconds = Date.parse(to) - Date.parse(from);
  return milliseconds > 0 ? milliseconds : 0;
};

/** The step whose agent turns out to be gone. Nobody knows how long it worked before that. */
function lostAgent(event: RunEvent): string | null {
  if (event.type === "agentRestarted") return event.stepId;
  return event.type === "stepEnded" && event.end.why === "restarted" ? event.stepId : null;
}

/** Adds up the time of a step until then. `goesOn` is since when it works from here on. */
function addUp(
  progress: Progress,
  stepId: string,
  { until, goesOn, isLost }: { until: string; goesOn: string | null; isLost: boolean },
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
      ...((isLost || atLeast) && { atLeast: true }),
    },
  });
}

// Two agents can be lost together, one event after the other. The app was away in the longest silence
// before such an event, so the second one is not counted up to the end of the first.
function noteSilence({ steps, silences, lastAt }: Progress, at: string) {
  if (lastAt === null) return;
  const silence = { from: lastAt, milliseconds: passed(lastAt, at) };
  for (const [stepId, { worked }] of steps) {
    if (!worked?.since) continue;
    const before = silences.get(stepId);
    if (!before || silence.milliseconds > before.milliseconds) silences.set(stepId, silence);
  }
}

/**
 * Has to be told of each event after it was taken in: adds up how long each agent worked, over all its
 * rounds. While a step waits for the person its time stands still, as that of a schedule does. Of an
 * agent that was lost, as when the app was closed, it counts up to the last event before that.
 */
export function noteWorked(progress: Progress, { at, event }: NumberedRunEvent): void {
  const lost = lostAgent(event);
  if (lost !== null) noteSilence(progress, at);
  progress.lastAt = at;
  for (const { id, kind } of progress.workflow.steps) {
    const step = progress.steps.get(id);
    if (!step || step.reused || (kind !== "agent" && kind !== "review")) continue;
    const isCounting = step.worked != null && step.worked.since !== null;
    const isAtWork = step.state === "working";
    const isLost = id === lost && isCounting;
    if (!isLost && isAtWork === isCounting) continue;
    const until = isLost ? (progress.silences.get(id)?.from ?? at) : at;
    addUp(progress, id, { until, goesOn: isAtWork ? at : null, isLost });
  }
}

/** The run is over without an event of its end, so its agents count up to the last one that there is. */
export function stopCounting(progress: Progress): void {
  for (const [stepId, { worked }] of progress.steps) {
    if (!worked?.since) continue;
    addUp(progress, stepId, { until: progress.lastAt ?? worked.since, goesOn: null, isLost: true });
  }
}
