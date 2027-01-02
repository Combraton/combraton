// The lines of the run for the log: what each one says, what the search finds in it, and its filter.
import { withoutAWord } from "@combraton/drawing";
import type { RunLog, RunLogEvent, RunView } from "@combraton/drawing/views";

import type { LogLine } from "../host.ts";
import { StepMark } from "../parts/step-mark.tsx";
import { RoundDivider } from "../step/round-divider.tsx";
import { stepName } from "../work/reading.ts";
import { EventLine, HandedInLine } from "./event-line.tsx";
import { wordsOf } from "./event-words.ts";
import { LogRow } from "./log-row.tsx";
import { isWrong } from "./trouble.ts";
import { Who } from "./who.tsx";

/** The key of a line of the run, for the way to it. */
export const keyOfLine = (number: number, index = 0): string => `run ${number} ${index}`;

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

// A question that is still open stands at the end, with its answers. What the same step asked before
// it stays in the log.
const openNumbers = ({ requests }: RunView, lines: RunLog["lines"]) =>
  requests.map(
    ({ stepId }) =>
      lines.findLast(({ event }) => event.type === "asked" && event.stepId === stepId)?.number,
  );

// What each agent handed in. The app keeps such a line only for a chat that shows nothing else, so that
// every step has a line. Where an agent stopped or failed, a line of the run tells why.
function handedIn({ workflow, steps }: RunView): LogLine[] {
  return steps.flatMap(({ stepId, chatId, state, reused, endedAt, line }) => {
    const step = workflow.steps.find(({ id }) => id === stepId);
    if (step === undefined || state !== "done" || reused || chatId === null || endedAt === null)
      return [];
    const saysHow = step.kind === "review" || line === withoutAWord;
    const words = saysHow ? line : `Handed in: ${line}`;
    const node = (
      <LogRow at={endedAt} who={<Who {...{ stepId, chatId }} />}>
        <HandedInLine>{words}</HandedInLine>
      </LogRow>
    );
    const key = `handed ${chatId}`;
    const own = { key, at: endedAt, words: `${step.name}\n${words}`, node };
    return [{ ...own, is: "said", isCut: false, silentChat: chatId }];
  });
}

/** The lines of a run that stand in no chat. */
export function logLines(run: RunView, lines: RunLog["lines"]): LogLine[] {
  return [...eventLines(run, lines), ...handedIn(run)];
}

function eventLines(run: RunView, lines: RunLog["lines"]): LogLine[] {
  const open = openNumbers(run, lines);
  return lines
    .filter(({ number, event }) => event.type !== "asked" || !open.includes(number))
    .map(({ number, at, event }, index, all) => ({
      // One end of a step can bring several notes.
      key: keyOfLine(number, all.slice(0, index).filter((one) => one.number === number).length),
      at,
      words: `${"stepId" in event && event.stepId ? stepName(run.workflow, event.stepId) : ""}\n${wordsOf(event)}`,
      is: filterOf(event),
      isCut: event.type === "check" && (event.missing > 0 || event.cutOff),
      node: nodeOf(run, at, event),
    }));
}
