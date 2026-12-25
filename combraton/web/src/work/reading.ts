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
 * The chat that the switch goes to: that of the chosen step, or else of the step that worked last,
 * or else the chat this work came from. `null` when no agent has said anything yet.
 */
export function chatToShow(work: WorkView, place: WorkPlace): string | null {
  const run = shownRun(work, place.runId);
  const chosen = run?.steps.find((step) => step.stepId === place.stepId);
  if (chosen?.chatId) return chosen.chatId;
  const started = (run?.steps ?? []).filter((step) => step.chatId !== null && step.startedAt);
  const last = started
    .toSorted((a, b) => (a.startedAt ?? "").localeCompare(b.startedAt ?? ""))
    .at(-1);
  return last?.chatId ?? work.startedFromChat?.chatId ?? null;
}

/** Whether this is a drawing of which nothing has run yet, so that there is no chat to go to. */
export const isOnlyPlan = (work: WorkView, place: WorkPlace): boolean =>
  work.workflow !== null && work.runs.length === 0 && chatToShow(work, place) === null;

/** Where the result of a step came from when it did not run in this run, or else `null`. */
export function takenFrom(
  work: Pick<WorkView, "startedFromChat">,
  run: Pick<RunView, "path">,
  view: Pick<StepView, "stepId" | "reused">,
): "your chat" | "the first path" | null {
  if (!view.reused) return null;
  const isChat = run.path === "first" && work.startedFromChat?.stepId === view.stepId;
  return isChat ? "your chat" : "the first path";
}
