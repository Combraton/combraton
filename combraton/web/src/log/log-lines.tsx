// The lines of the run for the log: what each one says, what the search finds in it, and its filter.
import type { OpenRequest, RunLog, RunLogEvent, RunView } from "@combraton/drawing/views";

import type { LogLine } from "../host.ts";
import { StepMark } from "../parts/step-mark.tsx";
import { RoundDivider, roundWords } from "../step/round-divider.tsx";
import { stepName } from "../work/reading.ts";
import { EventLine } from "./event-line.tsx";
import { LogRow } from "./log-row.tsx";
import { isWrong } from "./trouble.ts";
import { Who } from "./who.tsx";

/** The key of a line of the run, for the way to it. */
export const keyOfLine = (number: number, index = 0): string => `run ${number} ${index}`;

function wordsOf(event: RunLogEvent): string {
  switch (event.type) {
    case "round":
      return roundWords(event);
    case "check":
      return `Ran ${event.command}\n${event.output}`;
    case "undone":
      return event.files.join("\n");
    case "continued":
      return event.note;
    case "ended":
      return "You ended the run.";
    default:
      return event.text;
  }
}

function filterOf(event: RunLogEvent): LogLine["is"] {
  if (isWrong(event)) return "wrong";
  const isSaid = event.type === "asked" || event.type === "answered";
  return isSaid || (event.type === "continued" && event.note !== "") ? "said" : "other";
}

function Divider({ run, event }: { run: RunView; event: Extract<RunLogEvent, { type: "round" }> }) {
  const step = run.workflow.steps.find(({ id }) => id === event.stepId);
  const who = step && (
    <span className="flex min-w-0 shrink items-center gap-1.5 text-soft">
      <StepMark agent={"agent" in step ? step.agent : null} kind={step.kind} />
      <span className="truncate">{step.name}</span>
    </span>
  );
  return <RoundDivider {...event} who={who} />;
}

function nodeOf(run: RunView, at: string, event: RunLogEvent) {
  if (event.type === "round") return <Divider run={run} event={event} />;
  const stepId = event.type === "ended" ? null : event.stepId;
  return (
    <LogRow at={at} wrong={isWrong(event)} who={<Who stepId={stepId} />}>
      <EventLine event={event} />
    </LogRow>
  );
}

// A question that is still open stands at the end, with its answers.
const isOpen = (event: RunLogEvent, requests: readonly OpenRequest[]) =>
  event.type === "asked" && requests.some(({ stepId }) => stepId === event.stepId);

/** The lines of a run that stand in no chat. */
export function logLines(run: RunView, lines: RunLog["lines"]): LogLine[] {
  return lines
    .filter(({ event }) => !isOpen(event, run.requests))
    .map(({ number, at, event }, index, all) => ({
      // One end of a step can bring several notes.
      key: keyOfLine(number, all.slice(0, index).filter((one) => one.number === number).length),
      at,
      words: `${"stepId" in event && event.stepId ? stepName(run.workflow, event.stepId) : ""}\n${wordsOf(event)}`,
      is: filterOf(event),
      node: nodeOf(run, at, event),
    }));
}
