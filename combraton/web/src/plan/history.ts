// Who changed the drawing and when, as far as the server tells it. What it does not know is left out,
// and never guessed. It keeps one sentence for the last change, by whomever, and the agent that drew
// last with the time at which that began.
import { agentNames, listed, oneLine, showSentence } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";

import { stepBeingWritten, stepWords } from "../edit/writing.ts";
import type { DecidedProposal } from "../mending/use-decided.ts";
import { isLastChange, newestDone, proposedEvents } from "./proposed-events.ts";

/** One thing that happened to the drawing. */
export interface PlanEvent {
  /** `null` where nobody kept the time. */
  readonly at: string | null;
  readonly what: string;
  readonly more: readonly string[];
  /** What stands below that only when somebody asks for it. */
  readonly details?: { readonly title: string; readonly lines: readonly string[] };
}

const youAsked = ({ goal }: WorkView) => {
  const asked = oneLine(goal);
  return asked === "" ? [] : [`You had asked: “${asked}”`];
};

// An agent is at the first drawing, or none came of it. The person can have stopped it too. The page
// says why where the drawing would be, so it does not stand here again.
function notDrawn(work: WorkView): PlanEvent | null {
  const { drawnBy, workflow } = work;
  if (drawnBy === null || workflow !== null) return null;
  const name = agentNames[drawnBy.agent];
  const at = drawnBy.startedAt;
  if (drawnBy.isDrawing) return { at, what: `${name} is drawing it`, more: youAsked(work) };
  return { at, what: `${name} began to draw it, and no drawing came`, more: youAsked(work) };
}

// The first drawing. Its time is known until an agent draws again, and every change by one leaves a
// sentence.
function drawn(work: WorkView): PlanEvent {
  const { origin, sentBack, drawnBy, lastChange } = work;
  if (origin.kind === "template") {
    return { at: null, what: `Made from the template “${origin.name}”`, more: [] };
  }
  if (origin.kind === "chat") return { at: null, what: "Made from your chat", more: [] };
  if (origin.kind === "person") return { at: null, what: "Drawn by hand", more: [] };
  const isLast = lastChange === null && drawnBy !== null && !drawnBy.isDrawing && !drawnBy.mends;
  const checked = `The checker sent it back ${sentBack === 1 ? "once" : `${sentBack} times`}.`;
  return {
    at: isLast ? drawnBy.startedAt : null,
    what: `${agentNames[origin.agent]} drew it`,
    more: [...youAsked(work), ...(sentBack > 0 && isLast ? [checked] : [])],
  };
}

// What the server says after an agent was asked for a change and the drawing stayed.
const hasStayed = (sentence: string) =>
  /^(The drawing is as it was\.|Nothing was written for )/.test(sentence) ||
  / left the drawing as it was\.$/.test(sentence);

// The last change. A change by hand and one by an agent leave the same kind of sentence. A step of a
// run can have proposed it too, and then the page is told no name.
function changed(work: WorkView): readonly PlanEvent[] {
  const { lastChange, changedByHand, drawnBy, runs, workflow } = work;
  const asksForWords = (workflow?.blanks.length ?? 0) > 0;
  if (lastChange === null) {
    const what = asksForWords ? "Answered or changed by hand" : "Changed by hand";
    return changedByHand ? [{ at: null, what, more: [] }] : [];
  }
  const more = [lastChange];
  // While an agent draws, the name and the time are of what it does now.
  const last = drawnBy?.isDrawing ? null : drawnBy;
  if (hasStayed(lastChange)) {
    const what = last
      ? `${agentNames[last.agent]} was asked to change it`
      : "A change was asked for";
    return [{ at: last?.startedAt ?? null, what, more }];
  }
  if (last && !changedByHand && runs.length === 0) {
    return [{ at: last.startedAt, what: `${agentNames[last.agent]} changed it`, more }];
  }
  if (!changedByHand) return [{ at: null, what: "Changed", more }];
  if (drawnBy === null && runs.length === 0) return [{ at: null, what: "Changed by hand", more }];
  const some = `Some of it was ${asksForWords ? "answered or changed" : "changed"} by hand.`;
  return [{ at: null, what: "Changed", more: [lastChange, some] }];
}

// An agent that is asked for another drawing works on it now.
function goesOn({ drawnBy }: WorkView): readonly PlanEvent[] {
  if (!drawnBy?.isDrawing) return [];
  const { agent, startedAt } = drawnBy;
  const step = stepBeingWritten({ drawnBy });
  const what =
    step === null ? "is changing it" : `is writing ${stepWords(step)}, because you asked`;
  return [{ at: startedAt, what: `${agentNames[agent]} ${what}`, more: [] }];
}

function began(run: RunView): PlanEvent {
  const first = run.workflow.steps.filter(({ after }) => after.length === 0);
  const names = listed(first.map(({ name }) => `“${showSentence(name)}”`));
  const isSecond = run.branchedFrom !== null;
  return {
    at: run.startedAt,
    what: isSecond ? "The new path began" : "The run began",
    more: isSecond || names === "" ? [] : [`${names} came first.`],
  };
}

const timeOf = ({ at }: PlanEvent) => Date.parse(at ?? "");

/** What happened to the drawing, the newest first. `proposals` are the decided ones, the newest first. */
export function planEvents(
  work: WorkView,
  proposals: readonly DecidedProposal[] = [],
): readonly PlanEvent[] {
  const only = notDrawn(work);
  if (only !== null) return [only];
  const runs = work.runs.map(began).toReversed();
  const timed = [...runs, ...proposedEvents(proposals)].toSorted(
    (one, other) => timeOf(other) - timeOf(one),
  );
  const newest = newestDone(proposals);
  const isLast = newest !== undefined && isLastChange(work, newest);
  if (isLast && newest.state === "takenBack") return [...goesOn(work), ...timed, drawn(work)];
  const own = changed(isLast ? { ...work, lastChange: null } : work);
  // It has no time. But were it older than a proposal, that one would be the last change.
  const isAfter = newest !== undefined && !isLast;
  const place = isAfter ? timed.findIndex(({ at }) => at === newest.decidedAt) : timed.length;
  return [...goesOn(work), ...timed.toSpliced(place, 0, ...own), drawn(work)];
}
