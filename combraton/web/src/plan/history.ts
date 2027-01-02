// Who changed the drawing and when, as far as the server tells it. What it does not know is left out,
// and never guessed. It keeps one sentence for the last change, by whomever, with its time, the time of
// the last edit by hand, and the agent that drew last with the time at which that began.
import {
  agentNames,
  capital,
  goalChanged,
  listed,
  oneLine,
  showSentence,
} from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";

import { stepBeingWritten, stepWords } from "../edit/writing.ts";
import type { DecidedProposal } from "../mending/use-decided.ts";
import { doneBy, proposedEvents } from "./proposed-events.ts";

/** One thing that happened to the drawing. */
export interface PlanEvent {
  /** `null` where nobody kept the time. */
  readonly at: string | null;
  /** The time of what it surely came after, where it has none of its own. */
  readonly after?: string | null;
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
  if (origin.kind === "person") {
    return { at: null, what: origin.copyOf ? "Copied from other work" : "Drawn by hand", more: [] };
  }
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

const byHand = ({ workflow }: WorkView) =>
  (workflow?.blanks.length ?? 0) > 0 ? "answered or changed by hand" : "changed by hand";

// The last change of which there is a sentence. One by hand and one by an agent leave the same kind. A
// step of a run can have proposed it too, and then the page is told no name.
function said(work: WorkView, sentence: string): PlanEvent {
  const { lastChanged, changedByHand, changedByHandAt, drawnBy, runs } = work;
  if (sentence === goalChanged) {
    return { at: lastChanged?.at ?? null, what: goalChanged.slice(0, -1), more: [] };
  }
  const more = [sentence];
  // While an agent draws, the name and the time are of what it does now.
  const last = drawnBy?.isDrawing ? null : drawnBy;
  if (hasStayed(sentence)) {
    const what = last
      ? `${agentNames[last.agent]} was asked to change it`
      : "A change was asked for";
    return { at: last?.startedAt ?? null, what, more };
  }
  const at = lastChanged?.at ?? null;
  // An older app kept no times, so there every edit by hand can be this one.
  const isByHand = at === null ? changedByHand : at === changedByHandAt;
  if (last && !isByHand && runs.length === 0) {
    return { at: at ?? last.startedAt, what: `${agentNames[last.agent]} changed it`, more };
  }
  if (!isByHand) return { at, what: "Changed", more };
  const isSure = at !== null || (drawnBy === null && runs.length === 0);
  if (isSure) return { at, what: capital(byHand(work)), more };
  return { at, what: "Changed", more: [sentence, `Some of it was ${byHand(work)}.`] };
}

// The last edit by hand, where the sentence of the last change does not tell of it.
function editedByHand(work: WorkView, isSaid: boolean, wasTakenBack: boolean): PlanEvent | null {
  const { changedByHand, changedByHandAt, lastChanged } = work;
  const edit = { what: capital(byHand(work)), more: [] };
  if (changedByHandAt !== undefined) {
    return changedByHandAt === lastChanged?.at ? null : { ...edit, at: changedByHandAt };
  }
  // Taking a proposal back counts as a change by the person too, and has its own line.
  return changedByHand && !isSaid && !wasTakenBack ? { ...edit, at: null } : null;
}

// What changed the drawing besides the proposals of its chat. These have their own lines, and where
// nobody kept whether the last sentence is of one of them, it is left out.
function changed(work: WorkView, proposals: readonly DecidedProposal[]): readonly PlanEvent[] {
  const { lastChange, lastChanged } = work;
  const { hasChanged, wasTakenBack } = doneBy(proposals);
  const isOfProposal = lastChanged ? lastChanged.proposalId !== undefined : hasChanged;
  const isTold = lastChange !== null && (!isOfProposal || hasStayed(lastChange));
  const sentence = isTold ? said(work, lastChange) : null;
  const edit = editedByHand(work, isTold && lastChanged === undefined, wasTakenBack);
  return [edit, sentence].filter((one) => one !== null);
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

const timeOf = ({ at, after }: PlanEvent) => Date.parse(at ?? after ?? "");
const hasPlace = (event: PlanEvent) => !Number.isNaN(timeOf(event));

/** What happened to the drawing, the newest first. `proposals` are the decided ones, the newest first. */
export function planEvents(
  work: WorkView,
  proposals: readonly DecidedProposal[] = [],
): readonly PlanEvent[] {
  const only = notDrawn(work);
  if (only !== null) return [only];
  const runs = work.runs.map(began).toReversed();
  const all = [...changed(work, proposals), ...proposedEvents(proposals), ...runs];
  const timed = all.filter(hasPlace).toSorted((one, other) => timeOf(other) - timeOf(one));
  // What has no time stands below, right above the first drawing.
  const others = all.filter((event) => !hasPlace(event));
  return [...goesOn(work), ...timed, ...others, drawn(work)];
}
