// The person can change the drawing of a run while it runs, or go on after its end with another one.
// The saved run always holds the drawing of now. Its older events are read with that one too: what
// has begun is the same in both.
import { agentNames, describeChange, type Workflow } from "@combraton/drawing";
import type { Receipt, RunLogEvent } from "@combraton/drawing/views";
import {
  hasBegun,
  type NumberedRunEvent,
  readHistory,
  type RunEvent,
  withPlan,
} from "@combraton/runner";

import type { Progress } from "./progress.ts";
import { inputOf, type RunRecord } from "./records.ts";

/** The event that gave a run another drawing. */
export type PlanEvent = Extract<RunEvent, { readonly type: "planChanged" | "wentOn" }>;

/** Whether an event gave a run another drawing. */
export const isPlanEvent = (event: RunEvent): event is PlanEvent =>
  event.type === "planChanged" || event.type === "wentOn";

/** The run with the drawing of an event that brought one. After "wentOn" it is open again. */
export function takePlan(run: RunRecord, event: RunEvent): RunRecord {
  if (!isPlanEvent(event)) return run;
  const { wroteBefore, ...plan } = run.plan;
  // What the person changed by hand may take their older words back, and nobody can tell which. Behind a
  // change without words stand some of theirs that only the chat about the workflow has.
  const hasWords = event.proposedBy !== "person" && event.words.trim() !== "";
  const isKnown = hasWords && plan.given === undefined;
  return {
    ...run,
    plan: { ...withPlan(plan, event.workflow), ...(isKnown && wroteBefore && { wroteBefore }) },
    // Its mark stays (`going-on.ts`): the log can hold more, and the pages have not seen this yet.
    seen: { ...run.seen, begunWith: run.seen.begunWith ?? run.plan.workflow },
    // One that was merged comes here only when its events are read anew. Its receipt says what went over.
    ...(event.type === "wentOn" && run.mergedAt === null && { endedAt: null, receipt: null }),
  };
}

// The server's sentence says how to make its message shorter. Once the workflow is another one, nobody
// knows whether that is done, until Continue counts again. One that had begun stays as it was.
function adviceIsOver({ steps, workflow }: Progress, stepId: string): string | null {
  const wasTooLong = "did not start, because what it would be told was too long.";
  const step = steps.get(stepId);
  if (step === undefined) return `A step ${wasTooLong}`;
  if (step.chatId !== null) return null;
  const name = workflow.steps.find(({ id }) => id === stepId)?.name ?? "";
  return `“${name}” ${wasTooLong} The workflow was changed since then.`;
}

/** A pause can name a step that is gone since. Then it is the run that waits, and no step. */
export function planChanged(progress: Progress, { type }: PlanEvent): void {
  const { pause } = progress;
  if (pause?.stepId != null) {
    const { stepId, isTooLong, text } = pause;
    progress.pause = {
      ...pause,
      stepId: progress.steps.has(stepId) ? stepId : null,
      text: (isTooLong && adviceIsOver(progress, stepId)) || text,
    };
  }
  if (type === "planChanged") return;
  progress.state = "running";
  progress.endedAt = null;
}

/** The number of the drawing of now, which a change has to name, and the steps nobody can change. */
export function planOf(run: Pick<RunRecord, "plan">, events: readonly NumberedRunEvent[]) {
  const history = readHistory(inputOf(run, ""), events);
  const begun = run.plan.workflow.steps.filter(({ id }) => hasBegun(history, id));
  return { plan: history.plan, begun: begun.map(({ id }) => id) };
}

/** What each change did for the person, in one sentence, or `null` when the same happens as before. */
function changesIn(
  { plan, seen }: Pick<RunRecord, "plan" | "seen">,
  events: readonly NumberedRunEvent[],
) {
  let before: Workflow = seen.begunWith ?? plan.workflow;
  return events.flatMap(({ number, event }) => {
    if (!isPlanEvent(event)) return [];
    const what = describeChange(before, event.workflow);
    before = event.workflow;
    return [{ number, event, what }];
  });
}

const asProposed = ({ proposedBy }: PlanEvent) =>
  proposedBy === "person" ? "" : ` as ${agentNames[proposedBy]} proposed`;

/** The line of the log for the last of these events, which brought another drawing. */
export function planLineOf(
  run: Pick<RunRecord, "plan" | "seen">,
  events: readonly NumberedRunEvent[],
): RunLogEvent | null {
  const change = changesIn(run, events).at(-1);
  if (change === undefined) return null;
  const { event, what } = change;
  const by = asProposed(event);
  const changed = event.type === "planChanged" ? "Changed the workflow" : null;
  const wentOn = `Went on after the end${what === null ? "" : " and changed the workflow"}`;
  const did = changed ?? wentOn;
  const words = event.words.trim();
  const text = `${did}${by}${what === null ? "." : `: ${what}`}${words === "" ? "" : ` “${words}”`}`;
  // It belongs to no step. The page shows such a line with nothing in front.
  return { type: "answered", stepId: "", text };
}

/** What the receipt of a run says about its changed drawing. The person's words are not there. */
export const planLines = (
  run: Pick<RunRecord, "plan" | "seen">,
  events: readonly NumberedRunEvent[],
): Receipt["done"] =>
  changesIn(run, events).map(({ event, what }) => ({
    name: `${event.type === "wentOn" ? "You went on after the end" : "You changed the workflow"}${asProposed(event)}`,
    line: what ?? "",
  }));
