// Small questions about a piece of work that more than one screen asks.
import type { Workflow } from "@combraton/drawing";
import type { RunView, StepView, WorkView } from "@combraton/drawing/views";

import { filledLabels } from "../drawing/words.ts";
import type { WorkPlace } from "../host.ts";

/** The drawing with nothing chosen, where every page of a work starts. */
export const plainDrawing: WorkPlace = { page: "drawing", runId: null, stepId: null };

/** The run on screen: the one the page asks for, or else the newest. `null` before the first. */
export const shownRun = (work: WorkView, runId: string | null): RunView | null =>
  work.runs.find((run) => run.runId === runId) ?? work.runs.at(-1) ?? null;

/** The goal that a run was given. The work can have another one by now, from the chat it began in. */
export const goalOfRun = ({ goal }: Pick<WorkView, "goal">, run: RunView): string =>
  run.goal ?? goal;

/** The drawing on screen: that of the run, or the draft with the person's words in its labels. */
export const shownWorkflow = (work: WorkView, run: RunView | null): Workflow | null =>
  run?.workflow ?? (work.workflow && filledLabels(work.workflow, work.values));

/**
 * The work with what the person changes in its draft, also before that is saved. A run shows only
 * what it runs with, so there the changes wait.
 */
export const withEdits = (
  work: WorkView,
  run: RunView | null,
  edited: Pick<WorkView, "workflow" | "values"> | null,
): WorkView => (run === null && edited ? { ...work, ...edited } : work);

/** The name of a step for a heading, also when the drawing has lost it meanwhile. */
export const stepName = (workflow: Workflow | null, stepId: string): string =>
  workflow?.steps.find((step) => step.id === stepId)?.name ?? "This step";

/** How many questions, of a drawing or an agent, and permissions wait for the person, on all paths together. */
export const openRequests = (work: WorkView): number =>
  work.runs.reduce((count, run) => count + run.requests.length, 0);

/**
 * Who asks the person and who works, for every place that leads there. Those that ask stand in the
 * order in which they asked, the others as in the drawing.
 */
export function stepsOfNow({ steps, requests }: Pick<RunView, "steps" | "requests">) {
  const inTurn = new Map(
    requests.map(({ stepId }, index) => [stepId, index] as const).toReversed(),
  );
  const turnOf = ({ stepId }: StepView) => inTurn.get(stepId) ?? requests.length;
  const isAsking = ({ state }: StepView) => state === "needsYou";
  return {
    asks: steps.filter(isAsking).toSorted((one, other) => turnOf(one) - turnOf(other)),
    works: steps.filter(({ state }) => state === "working"),
  };
}

/**
 * Whether this place shows the whole workflow without its drawing. The log of a drawing that never
 * ran is empty, so an old link to it leads there too.
 */
export const isWorkflowPage = (work: WorkView, { page }: WorkPlace): boolean =>
  page === "workflow" || (page === "steps" && work.runs.length === 0);

/** Where the result of a step can come from when it did not run in this run. */
export type TakenFrom = "your chat" | "the first path" | `run ${number}`;

/** Where all results of a run come from that it did not make itself, but for the chat's own one. */
export const sourceOf = ({ path, begunFrom }: Pick<RunView, "path" | "begunFrom">): TakenFrom =>
  path === "first" && begunFrom ? `run ${begunFrom.number}` : "the first path";

/** Where the result of a step came from when it did not run in this run, or else `null`. */
export function takenFrom(
  work: Pick<WorkView, "startedFromChat">,
  run: Pick<RunView, "path" | "begunFrom">,
  view: Pick<StepView, "stepId" | "reused">,
): TakenFrom | null {
  if (!view.reused) return null;
  const isChat = run.path === "first" && work.startedFromChat?.stepId === view.stepId;
  return isChat ? "your chat" : sourceOf(run);
}
