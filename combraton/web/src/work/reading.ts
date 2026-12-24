// Small questions about a piece of work that more than one screen asks.
import type { RunView, WorkView } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";

/** The drawing with nothing chosen, where every page of a work starts. */
export const plainDrawing: WorkPlace = { page: "drawing", runId: null, stepId: null };

/** The run on screen: the one the page asks for, or else the newest. `null` before the first. */
export const shownRun = (work: WorkView, runId: string | null): RunView | null =>
  work.runs.find((run) => run.runId === runId) ?? work.runs.at(-1) ?? null;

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
