import { isChatCard, type Loop, type Step, givesUp } from "@combraton/drawing";
import type { Trouble } from "@combraton/drawing/views";

import { type Finished, loopKey, type RunHistory, type StepHistory } from "./history.ts";
import { COULD_NOT_RUN } from "./one-line.ts";
import type { RunEvent } from "./run-events.ts";
import type { RunInput } from "./runs.ts";

/** What a run does next. "wait" means that only the person can bring it further. */
export type Move =
  /** Several only when all of them read. A step that is working already is among them. */
  | { readonly type: "work"; readonly stepIds: readonly [string, ...string[]] }
  | { readonly type: "check"; readonly stepId: string }
  | { readonly type: "ask"; readonly stepId: string }
  | {
      readonly type: "sendBack";
      readonly events: readonly Extract<RunEvent, { type: "sentBack" }>[];
    }
  | { readonly type: "pause"; readonly event: Extract<RunEvent, { type: "paused" }> }
  | { readonly type: "wait" }
  | { readonly type: "finish" }
  | { readonly type: "end" }
  | { readonly type: "over" };

interface Place {
  readonly input: RunInput;
  readonly history: RunHistory;
}

/** Whether a step only reads, so that it can work beside others and its changes are undone. */
export const onlyReads = (step: Step) =>
  (step.kind === "agent" || step.kind === "review") && step.files === "reads";

/** Whether a redo of this step starts from the files before it. All others only look at files. */
export const mayChangeFiles = (step: Step) => step.kind === "agent" && step.files === "changes";

const historyOf = ({ history }: Place, { id }: Step): StepHistory => {
  const step = history.steps.get(id);
  if (step === undefined) throw new Error(`The history has no step ${id}.`);
  return step;
};

const pause = (step: Step, why: Trouble, text: string): Move => ({
  type: "pause",
  event: { type: "paused", stepId: step.id, why, text },
});

/** How the words of a check begin when they send work back. Its output comes after that. */
export const failedWords = (command: string) => `The command "${command}" failed.`;

/** What a review or a check wants changed, or `null` when it is content or was let through. */
const complaintOf = (step: Step, finished: Finished): string | null => {
  if (finished.kind === "check" && finished.exitCode !== 0) {
    return `${failedWords(finished.command)}\n\n${finished.output}`.trim();
  }
  if (step.kind !== "review" || finished.kind !== "agent") return null;
  if (finished.end.verdict !== "sendBack") return null;
  return finished.end.mustChange ?? finished.end.said;
};

/** No agent can mend a command that never ran, so only the person can go on. */
const neverRan = (finished: Finished) =>
  finished.kind === "check" &&
  finished.exitCode === null &&
  finished.output.startsWith(COULD_NOT_RUN);

/**
 * The nearest agent before a step. A review or a check cannot mend anything, and nobody works on the
 * chat that the work began in. What a check finds, only an agent can mend that changes files.
 */
function agentBefore(
  steps: readonly Step[],
  step: Step,
  isLeftOut: (one: Step) => boolean = () => false,
): Step | null {
  const seen = new Set<string>();
  let nearest: Step | null = null;
  let row: readonly string[] = step.after;
  while (row.length > 0) {
    const here = steps.filter(({ id }) => row.includes(id) && !seen.has(id));
    const agents = here.filter(
      (one) => one.kind === "agent" && !isChatCard(one) && !isLeftOut(one),
    );
    nearest ??= agents[0] ?? null;
    const agent = agents.find((one) => !onlyReads(one));
    if (agent !== undefined) return agent;
    if (nearest !== null && step.kind !== "check") return nearest;
    for (const { id } of here) seen.add(id);
    row = here.flatMap(({ after }) => after);
  }
  return nearest;
}

// Who gets the note of a person to a question. The step that ran in the chat before the run gets it
// only when nobody else can: nobody of this run did it, unless it was done anew.
function noteGoesTo(place: Place, step: Step): Step | null {
  const { steps } = place.input.workflow;
  const isInChat = ({ id }: Step) =>
    place.history.steps.get(id)?.finished?.kind === "reused" &&
    place.input.reused.some(({ stepId, inChat }) => stepId === id && inChat === true);
  return agentBefore(steps, step, isInChat) ?? agentBefore(steps, step);
}

const wentBack = (place: Place, from: Step, to: string, note: string, personSays?: string) =>
  ({
    type: "sentBack",
    from: from.id,
    to,
    round: (place.history.steps.get(to)?.rounds ?? 0) + 1,
    note,
    ...(personSays === undefined ? {} : { personSays }),
  }) as const;

const loopFrom = ({ input }: Place, step: Step): Loop | undefined =>
  input.workflow.loops.find(({ from }) => from === step.id);

/** Why the run cannot go past a step that came to an end. */
const troubleAt = (place: Place, step: Step): Move | null => {
  const { finished, letThrough, mend } = historyOf(place, step);
  if (finished === null) return null;
  if (finished.kind === "agent" && finished.end.outcome !== "done") {
    const { why, reason } = finished.end;
    return pause(step, why ?? "agentFailed", reason ?? `"${step.name}" did not finish.`);
  }
  if (letThrough || mend !== null || complaintOf(step, finished) === null) return null;
  const loop = loopFrom(place, step);
  if (loop === undefined || neverRan(finished)) {
    // Without an arrow back, a review is only an opinion, and the next steps can read it.
    if (step.kind === "review") return null;
    return pause(step, "checkFailed", `The check "${step.name}" failed.`);
  }
  if ((place.history.loopsUsed.get(loopKey(loop)) ?? 0) < loop.max) return null;
  const often = loop.max === 1 ? "once" : `${loop.max} times`;
  const what = step.kind === "check" ? "still fails" : "still wants changes";
  return pause(step, "loopLimit", `"${step.name}" ${what} after going back ${often}.`);
};

const sendsBack = (place: Place, step: Step) => {
  const { finished, letThrough, mend } = historyOf(place, step);
  if (finished === null) return [];
  const loop = loopFrom(place, step);
  const byPerson =
    mend ??
    (finished.kind === "question" && finished.answer.kind === "sendBack"
      ? finished.answer.note
      : null);
  const complaint = letThrough ? null : complaintOf(step, finished);
  if (byPerson !== null) {
    const agent =
      step.kind === "question"
        ? noteGoesTo(place, step)
        : agentBefore(place.input.workflow.steps, step);
    const to = loop?.backTo ?? agent?.id ?? step.id;
    const note = complaint === null ? byPerson : `${byPerson}\n\n${complaint}`;
    return [wentBack(place, step, to, note, byPerson)];
  }
  if (complaint === null || loop === undefined) return [];
  return [wentBack(place, step, loop.backTo, complaint)];
};

const endsTheRun = (place: Place, step: Step) => {
  const { finished } = historyOf(place, step);
  if (step.kind !== "question" || finished?.kind !== "question") return false;
  const { answer } = finished;
  return answer.kind === "choose" && givesUp(step.answers, step.answers[answer.index]);
};

const startNext = (place: Place): Move => {
  const { steps } = place.input.workflow;
  const isDone = (id: string) => place.history.steps.get(id)?.finished != null;
  const left = steps.filter(({ id }) => !isDone(id));
  if (left.length === 0) return { type: "finish" };
  const ready = left.filter(({ after }) => after.every(isDone));
  const working = ready.find((step) => historyOf(place, step).working !== null);
  // One that can change files, a check and a question each run alone.
  const alone = working !== undefined && !onlyReads(working) ? working : undefined;
  const readers = alone === undefined ? ready.filter(onlyReads) : [];
  const [reader, ...others] = readers;
  if (reader !== undefined) {
    return { type: "work", stepIds: [reader.id, ...others.map(({ id }) => id)] };
  }
  const step = alone ?? ready[0];
  if (step === undefined) {
    return pause(left[0]!, "agentFailed", "The steps that are left wait for each other.");
  }
  if (step.kind === "check") return { type: "check", stepId: step.id };
  if (step.kind !== "question") return { type: "work", stepIds: [step.id] };
  if (historyOf(place, step).working?.requestId != null) return { type: "wait" };
  return { type: "ask", stepId: step.id };
};

/** Decides what comes next, from the drawing and what happened so far and nothing else. */
export function nextMove(input: RunInput, history: RunHistory): Move {
  const place = { input, history };
  if (history.over) return { type: "over" };
  if (history.paused) return { type: "wait" };
  const { steps } = input.workflow;
  for (const step of steps) {
    const trouble = troubleAt(place, step);
    if (trouble !== null) return trouble;
  }
  if (steps.some((step) => endsTheRun(place, step))) return { type: "end" };
  const events = steps.flatMap((step) => sendsBack(place, step));
  return events.length > 0 ? { type: "sendBack", events } : startNext(place);
}
