// The text a person copies to ask someone for help with a whole run. Like the report about one step
// it hides what may open a door or name the person, who reads it before it goes.
import { stepOrder } from "@combraton/drawing";
import type { RunLog, RunView, WorkView } from "@combraton/drawing/views";

import { ranLook } from "../drawing/looks.ts";
import { pathNames } from "../receipt/words.ts";
import { lastLines } from "../step/output.ts";
import { safeText } from "../step/safe-text.ts";
import { duration, tookBetween } from "../step/times.ts";
import { goalOfRun, stepName, takenFrom } from "../work/reading.ts";
import { whoDoes } from "./log-steps.ts";
import { isWrong } from "./trouble.ts";

/** What a report about a run is written from. */
export interface RunFacts {
  readonly work: Pick<WorkView, "goal" | "title" | "startedFromChat">;
  readonly run: RunView;
  /** `null` when they could not be read. */
  readonly lines: RunLog["lines"] | null;
  /** All that the last failed check printed, or `null` when it could not be read. */
  readonly output: string | null;
  readonly versions: string;
  /** The person's home folder, when the app knows it. Its name is hidden everywhere. */
  readonly home: string | null;
}

const MOST_LINES = 40;

type Clean = (text: string) => string;

function stepLines({ work, run }: RunFacts, clean: Clean): readonly string[] {
  return stepOrder(run.workflow).flatMap((id, index) => {
    const step = run.workflow.steps.find((one) => one.id === id);
    const view = run.steps.find(({ stepId }) => stepId === id);
    if (step === undefined || view === undefined) return [];
    const { word } = ranLook(step, view, takenFrom(work, run, view));
    const { startedAt, endedAt, round } = view;
    const took = tookBetween(startedAt, endedAt);
    const time = took === null ? "" : `, ${duration(took)}`;
    const head = `${index + 1}. ${clean(step.name)} (${whoDoes(step)}), round ${round}${time}`;
    return [`${head}: ${word}. ${clean(view.line)}`.trimEnd()];
  });
}

/** The last check that failed, whose output says most. */
export const lastFailed = (lines: RunLog["lines"]) =>
  lines.flatMap(({ event }) => (event.type === "check" && isWrong(event) ? [event] : [])).at(-1);

function troubles(run: RunView, lines: RunLog["lines"], clean: Clean): readonly string[] {
  return lines.flatMap(({ at, event }) => {
    if (!isWrong(event)) return [];
    if (event.type === "paused") return [`- ${at} Paused: ${clean(event.text)}`];
    if (event.type !== "check") return [];
    const code = event.exitCode === null ? "did not run to its end" : `exit ${event.exitCode}`;
    const name = clean(stepName(run.workflow, event.stepId));
    return [`- ${at} ${name}, round ${event.round}: ${clean(event.command)} (${code})`];
  });
}

// What it says about failures. A gap is named, because its reader would take it for "nothing failed".
function wentWrong({ run, lines, output }: RunFacts, clean: Clean): readonly string[] {
  if (lines === null) {
    return ["\nThe log of this run could not be read, so what failed is not in here."];
  }
  const wrong = troubles(run, lines, clean);
  const all = wrong.length === 0 ? [] : [`\nChecks that failed, and pauses:\n${wrong.join("\n")}`];
  if (lastFailed(lines) === undefined || output === "") return all;
  if (output === null) return [...all, "\nThe output of the last failed check could not be read."];
  return [...all, `\nLast lines of the output:\n${lastLines(clean(output), MOST_LINES)}`];
}

/** The report about a run, as plain text, safe to paste anywhere. */
export const runReport = (facts: RunFacts): string =>
  safeText(facts.home, (clean) =>
    [
      `Goal: ${clean(goalOfRun(facts.work, facts.run))}`,
      `Work: ${clean(facts.work.title)}, ${pathNames[facts.run.path].toLowerCase()}`,
      `State: ${clean(facts.run.now)}`,
      `\nSteps:\n${stepLines(facts, clean).join("\n")}`,
      ...wentWrong(facts, clean),
      "\nWhat the agents said is not in here. The chat of each step has its own report.",
      `Versions: ${facts.versions}`,
    ].join("\n"),
  );
