// The text a person copies to ask someone for help with a whole run. Like the report about one step
// it hides what may open a door or name the person, who reads it before it goes.
import type { RunLog, RunView, WorkView } from "@combraton/drawing/views";

import { ranLook } from "../drawing/cards.ts";
import { pathNames } from "../receipt/words.ts";
import { lastLines } from "../step/output.ts";
import { cleanerOf } from "../step/secrets.ts";
import { duration } from "../step/times.ts";
import { stepName, takenFrom } from "../work/reading.ts";
import { whoDoes } from "./log-steps.ts";
import { isWrong } from "./trouble.ts";

/** What a report about a run is written from. */
export interface RunFacts {
  readonly work: Pick<WorkView, "goal" | "title" | "startedFromChat">;
  readonly run: RunView;
  readonly lines: RunLog["lines"];
  readonly versions: string;
  /** The person's home folder, when the app knows it. Its name is hidden everywhere. */
  readonly home: string | null;
}

const MOST_LINES = 40;

function stepLines({ work, run }: RunFacts): readonly string[] {
  return run.workflow.steps.flatMap((step, index) => {
    const view = run.steps.find(({ stepId }) => stepId === step.id);
    if (view === undefined) return [];
    const { word } = ranLook(step, view, takenFrom(work, run, view));
    const { startedAt, endedAt, round } = view;
    const time =
      startedAt && endedAt ? `, ${duration(Date.parse(endedAt) - Date.parse(startedAt))}` : "";
    const head = `${index + 1}. ${step.name} (${whoDoes(step)}), round ${round}${time}`;
    return [`${head}: ${word}. ${view.line}`.trimEnd()];
  });
}

function troubles({ run, lines }: RunFacts): readonly string[] {
  return lines.flatMap(({ at, event }) => {
    if (!isWrong(event)) return [];
    if (event.type === "paused") return [`- ${at} Paused: ${event.text}`];
    if (event.type !== "check") return [];
    const code = event.exitCode === null ? "did not run to its end" : `exit ${event.exitCode}`;
    const name = stepName(run.workflow, event.stepId);
    return [`- ${at} ${name}, round ${event.round}: ${event.command} (${code})`];
  });
}

/** The report about a run, as plain text, safe to paste anywhere. */
export function runReport(facts: RunFacts): string {
  const { work, run, lines, versions, home } = facts;
  const wrong = troubles(facts);
  const last = lines.findLast(({ event }) => event.type === "check" && isWrong(event))?.event;
  const output = last?.type === "check" ? last.output : "";
  const parts = [
    `Goal: ${work.goal}`,
    `Work: ${work.title}, ${pathNames[run.path].toLowerCase()}`,
    `State: ${run.now}`,
    `\nSteps:\n${stepLines(facts).join("\n")}`,
    wrong.length === 0 ? null : `\nChecks that failed, and pauses:\n${wrong.join("\n")}`,
    output === "" ? null : `\nLast lines of the output:\n${lastLines(output, MOST_LINES)}`,
    "\nWhat the agents said is not in here. The chat of each step has its own report.",
    `Versions: ${versions}`,
  ];
  const text = parts.filter((part) => part !== null).join("\n");
  return cleanerOf([text], home)(text);
}
