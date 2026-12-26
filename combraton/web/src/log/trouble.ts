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
  if (event.line !== undefined) return event.line;
  return event.exitCode === null
    ? "The check did not run to its end."
    : `The check failed with exit code ${event.exitCode}.`;
}

const stepIdOf = (event: RunLogEvent) => ("stepId" in event ? event.stepId : null);

const checksAfter = ({ number, event }: Line, lines: readonly Line[]) =>
  lines.flatMap((one) =>
    one.number > number && one.event.type === "check" && one.event.stepId === stepIdOf(event)
      ? [one.event]
      : [],
  );

const isCheck = ({ event }: Line, { workflow }: RunView): boolean =>
  event.type === "check" ||
  workflow.steps.some(({ id, kind }) => id === stepIdOf(event) && kind === "check");

// Mended is only what the same step proved later: its check passed, or it came to a good end.
function isMended(line: Line, lines: readonly Line[], run: RunView): boolean {
  const isStanding =
    run.pause !== null && lines.findLast(({ event }) => event.type === "paused") === line;
  if (isStanding) return false;
  // A fault inside the app belongs to no step. The move that broke off was made again later.
  if (stepIdOf(line.event) === null) return run.state === "done";
  if (isCheck(line, run)) return checksAfter(line, lines).some(({ exitCode }) => exitCode === 0);
  const step = run.steps.find(({ stepId }) => stepId === stepIdOf(line.event));
  return step?.state === "done" && step.endedAt !== null && step.endedAt > line.at;
}

// The person let the run go on, and the step has not worked again since.
function wentOnWithout(line: Line, lines: readonly Line[], run: RunView): boolean {
  const stepId = stepIdOf(line.event);
  if (stepId === null) return false;
  const isLetOn = lines.some(
    ({ number, event }) =>
      number > line.number && event.type === "continued" && !event.redo && event.stepId === stepId,
  );
  if (!isLetOn) return false;
  if (isCheck(line, run)) return checksAfter(line, lines).length === 0;
  const step = run.steps.find((one) => one.stepId === stepId);
  return step?.state !== "working" && !(step?.endedAt && step.endedAt > line.at);
}

function afterIt(line: Line, lines: readonly Line[], run: RunView): string {
  if (run.pause !== null) return "";
  if (wentOnWithout(line, lines, run)) return " You went on without it.";
  return run.state === "running" || run.state === "needsYou" ? " The run goes on." : "";
}

/**
 * The last thing that went wrong in a run and is not mended, or else the last one that was. `null`
 * when nothing did. `runs` are all paths of the work, because each of them can be the merged one.
 */
export function lastTrouble(
  lines: readonly Line[],
  run: RunView,
  runs: readonly RunView[] = [run],
): Trouble | null {
  const wrong = lines.filter(({ event }) => isWrong(event));
  const open = wrong.findLast((line) => !isMended(line, lines, run));
  const last = open ?? wrong.at(-1);
  if (last === undefined) return null;
  const { number, event } = last;
  const what = howItWentWrong(event);
  if (open) {
    const output = event.type === "check" ? event.output || null : null;
    return { number, sentence: `${what}${afterIt(last, lines, run)}`, output, over: null };
  }
  // A pause that follows a failed check is the same trouble.
  const failed = wrong.filter((one) => one.event.type === "check").length;
  const times = failed === 0 ? wrong.length : failed;
  const isMerged = runs.some(({ mergedAt }) => mergedAt !== null);
  return {
    number,
    sentence: `${what}${isMerged ? "" : " Nothing was merged."}`,
    output: null,
    over: `Went wrong ${times === 1 ? "once" : `${times} times`}, then fixed`,
  };
}
