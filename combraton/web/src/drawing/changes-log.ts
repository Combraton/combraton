// What the log of a run adds to "What changed": the results that a later round has replaced.
import { checkLine, type Step, type Workflow } from "@combraton/drawing";
import type { RunLog, RunLogEvent } from "@combraton/drawing/views";

/** A line of "What changed" before it is cut into a heading and the rest. */
export interface Happened {
  readonly key: string;
  readonly at: string;
  readonly step: Step;
  readonly says: string;
  readonly more: string;
}

type Line = RunLog["lines"][number];
type EventOf<Type extends RunLogEvent["type"]> = Extract<RunLogEvent, { readonly type: Type }>;

const stepBy = ({ steps }: Workflow, is: (step: Step) => boolean) => steps.filter(is).slice(0, 1);

// An older server sends no sentence. Of an output that was cut, a number of tests could be that of its last part only.
const checkSays = ({ exitCode, line, output, missing, cutOff }: EventOf<"check">) =>
  line ?? checkLine(exitCode, missing > 0 || cutOff ? "" : output);

function ofCheck(workflow: Workflow, { number, at }: Line, event: EventOf<"check">): Happened[] {
  return stepBy(workflow, ({ id }) => id === event.stepId).map((step) => ({
    key: `run ${number}`,
    at,
    step,
    says: checkSays(event),
    more: "",
  }));
}

// A check that sent the work back has told that it failed. A review and the person say it here.
function ofRound(workflow: Workflow, { number, at }: Line, event: EventOf<"round">): Happened[] {
  return event.reasons.flatMap(({ by, name, why }, index) => {
    if (by === "check") return [];
    const says = by === "you" ? "You sent the work back" : "Sent the work back";
    const steps = stepBy(workflow, (step) => step.name === name);
    return steps.map((step) => ({
      key: `run ${number} ${index}`,
      at,
      step,
      says,
      more: why,
    }));
  });
}

// The same round of a step begins a second time after a restart, and that is no more news.
const isRepeated = ({ number, event }: Line, lines: readonly Line[]) =>
  event.type === "round" &&
  lines.some(
    (one) =>
      one.number < number &&
      one.event.type === "round" &&
      one.event.stepId === event.stepId &&
      one.event.round === event.round,
  );

/** What the lines of the run tell of checks that ended and of work that was sent back. */
export const inLog = (workflow: Workflow, lines: readonly Line[]): readonly Happened[] =>
  lines.flatMap((line) => {
    const { event } = line;
    if (event.type === "check") return ofCheck(workflow, line, event);
    if (event.type !== "round" || isRepeated(line, lines)) return [];
    return ofRound(workflow, line, event);
  });
