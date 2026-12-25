// What went wrong last in a run, told from its events alone. What an agent said is not asked.
import type { RunLog, RunLogEvent, RunView } from "@combraton/drawing/views";

type Line = RunLog["lines"][number];

/** The last thing that went wrong. */
export interface Trouble {
  /** The line of the log that tells it. */
  readonly number: number;
  readonly sentence: string;
  /** What the failed command printed last, while it is not mended. */
  readonly output: string | null;
  /** The title when it was mended since, or `null`. */
  readonly over: string | null;
}

/** Whether a line tells of something that went wrong. */
export const isWrong = (event: RunLogEvent): boolean =>
  event.type === "check" ? event.exitCode !== 0 : event.type === "paused" && !event.byYou;

function howItWentWrong(event: RunLogEvent): string {
  if (event.type === "paused") return event.text;
  if (event.type !== "check") return "";
  return event.exitCode === null
    ? "The check did not run to its end."
    : `The check failed with exit code ${event.exitCode}.`;
}

// Each check that failed has passed later. A pause is over when the run has gone on.
function isMended(lines: readonly Line[], { state, pause }: RunView): boolean {
  if (pause !== null || state === "ended") return false;
  return lines.every(({ event }, index) => {
    if (!isWrong(event)) return true;
    const later = lines.slice(index + 1).map((one) => one.event);
    if (event.type !== "check") return later.some(({ type }) => type === "continued");
    return later.some(
      (one) => one.type === "check" && one.stepId === event.stepId && one.exitCode === 0,
    );
  });
}

function afterIt({ state, mergedAt }: RunView, over: boolean): string {
  if (over) return mergedAt === null ? " Nothing was merged." : "";
  return state === "running" || state === "needsYou" ? " The run goes on." : "";
}

/** The last thing that went wrong in a run, or `null` when nothing did. */
export function lastTrouble(lines: readonly Line[], run: RunView): Trouble | null {
  const wrong = lines.filter(({ event }) => isWrong(event));
  const last = wrong.at(-1);
  if (last === undefined) return null;
  const isOver = isMended(lines, run);
  // A pause that follows a failed check is the same trouble.
  const failed = wrong.filter(({ event }) => event.type === "check").length;
  const times = failed === 0 ? wrong.length : failed;
  const often = times === 1 ? "once" : `${times} times`;
  return {
    number: last.number,
    sentence: `${howItWentWrong(last.event)}${afterIt(run, isOver)}`,
    output: !isOver && last.event.type === "check" ? last.event.output || null : null,
    over: isOver ? `Went wrong ${often}, then fixed` : null,
  };
}
