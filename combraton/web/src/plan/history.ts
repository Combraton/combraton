// Who changed the drawing and when, as far as the server tells it. What it does not know is left out,
// and never guessed.
import { agentNames, listed, oneLine, showSentence } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";

/** One thing that happened to the drawing. */
export interface PlanEvent {
  /** `null` where nobody kept the time. */
  readonly at: string | null;
  readonly what: string;
  readonly more: readonly string[];
}

// The first drawing. Only while nothing came after it is its time still known.
function drawn(work: WorkView, isChanged: boolean): PlanEvent {
  const { origin, goal, sentBack, drawnBy } = work;
  if (origin.kind === "template") {
    return { at: null, what: `Made from the template “${origin.name}”`, more: [] };
  }
  if (origin.kind === "chat") return { at: null, what: "Made from your chat", more: [] };
  if (origin.kind === "person") return { at: null, what: "Drawn by hand", more: [] };
  const asked = oneLine(goal);
  const checked = `The checker sent it back ${sentBack === 1 ? "once" : `${sentBack} times`}.`;
  return {
    at: isChanged ? null : (drawnBy?.startedAt ?? null),
    what: `${agentNames[origin.agent]} drew it`,
    more: [
      ...(asked === "" ? [] : [`You had asked: “${asked}”`]),
      ...(sentBack === 0 || isChanged ? [] : [checked]),
    ],
  };
}

// The last change. By hand and by an agent both leave one sentence, and only one of them a time.
function changed({ lastChange, changedByHand, drawnBy }: WorkView): readonly PlanEvent[] {
  if (changedByHand) {
    return [{ at: null, what: "Changed by hand", more: lastChange === null ? [] : [lastChange] }];
  }
  if (lastChange === null) return [];
  return drawnBy === null
    ? [{ at: null, what: "Changed", more: [lastChange] }]
    : [
        {
          at: drawnBy.startedAt,
          what: `${agentNames[drawnBy.agent]} changed it`,
          more: [lastChange],
        },
      ];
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

/** What happened to the drawing, the newest first. */
export function planEvents(work: WorkView): readonly PlanEvent[] {
  const changes = changed(work);
  return [...work.runs.map(began).toReversed(), ...changes, drawn(work, changes.length > 0)];
}
