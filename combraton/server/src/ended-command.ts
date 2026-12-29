// How the command of a check ended, for the page that opens its step.
import type { StepDetails } from "@combraton/drawing/views";
import { MOST_OUTPUT, type NumberedRunEvent } from "@combraton/runner";

import { lastLines } from "./last-lines.ts";

interface Round {
  readonly stepId: string;
  readonly round: number;
}

// When the command began and ended. A command that the app was stopped in has no known end.
function timesOf(events: readonly NumberedRunEvent[], end: number, { stepId, round }: Round) {
  const next = events[end + 1]?.event;
  if (next?.type === "paused" && next.why === "restarted" && next.stepId === stepId) return {};
  const start = events
    .slice(0, end)
    .findLast(
      ({ event }) =>
        event.type === "stepStarted" && event.stepId === stepId && event.round === round,
    );
  const ended = events[end];
  return start && ended ? { startedAt: start.at, endedAt: ended.at } : {};
}

/** The last command of this round that ended, or `null` when none did. */
export function endedCommand(
  events: readonly NumberedRunEvent[],
  about: Round,
): StepDetails["command"] {
  const at = events.findLastIndex(
    ({ event }) =>
      event.type === "checkEnded" && event.stepId === about.stepId && event.round === about.round,
  );
  const check = events[at]?.event;
  if (check?.type !== "checkEnded") return null;
  const { command, exitCode, output } = check;
  // The runner saves only the end of a long output.
  const isCut = output.length >= MOST_OUTPUT;
  return {
    command,
    exitCode,
    output,
    lastLines: lastLines({ text: output, isCut, goesOn: false }),
    ...timesOf(events, at, about),
  };
}
