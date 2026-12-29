// Where every step of a run stands in time.
import type { AgentId, Step } from "@combraton/drawing";
import type { RunView, StepView, WorkView } from "@combraton/drawing/views";

import { ranLook } from "../drawing/looks.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import type { StateLook } from "../parts/state-word.tsx";
import { takenFrom } from "../work/reading.ts";
import { momentOf } from "./times.ts";

/** A stretch of time in milliseconds. */
export interface Span {
  readonly from: number;
  readonly to: number;
}

/** One line of the timeline: a step, or the pause of the run. */
export interface TimeRow {
  /** `null` for a pause that stands at no step. */
  readonly stepId: string | null;
  readonly name: string;
  readonly who: string;
  readonly agent: AgentId | null;
  readonly state: StateLook | null;
  /** `null` while the step has not started. */
  readonly span: Span | null;
  /** The whole stretch was the person's turn: a question step, or a pause. */
  readonly waits: boolean;
  /** What its agent asks the person for now. When it began to ask is not known. */
  readonly asks: "Permission" | "Question" | null;
}

/** All lines of a run, on one scale. */
export interface Timeline {
  readonly rows: readonly TimeRow[];
  readonly whole: Span;
  /** How much of the time the run waited for the person, as far as the run tells it. */
  readonly waited: number;
}

const spanOf = (view: StepView | undefined, now: number): Span | null => {
  const from = momentOf(view?.startedAt);
  if (from === null || !view || view.state === "waiting") return null;
  return { from, to: view.endedAt ? (momentOf(view.endedAt) ?? from) : Math.max(from, now) };
};

function whoOf(step: Step): Pick<TimeRow, "who" | "agent"> {
  if (step.kind === "question") return { who: "You", agent: null };
  if (step.kind === "check") return { who: "Proof", agent: null };
  return { who: agentNames[step.agent], agent: step.agent };
}

function asksOf(run: RunView, stepId: string): TimeRow["asks"] {
  const kinds = run.requests.flatMap((one) => (one.stepId === stepId ? [one.kind] : []));
  if (kinds.includes("permission")) return "Permission";
  return kinds.includes("agentQuestion") ? "Question" : null;
}

function rowOf(work: WorkView, run: RunView, step: Step, now: number): TimeRow {
  const view = run.steps.find((one) => one.stepId === step.id);
  return {
    stepId: step.id,
    name: step.name,
    ...whoOf(step),
    state:
      view && view.state !== "waiting" ? ranLook(step, view, takenFrom(work, run, view)) : null,
    span: spanOf(view, now),
    waits: step.kind === "question",
    asks: asksOf(run, step.id),
  };
}

// A paused run has waited since its step ended, or else since the last thing that ended.
function pauseRow(run: RunView, now: number): TimeRow | null {
  if (!run.pause || run.endedAt !== null) return null;
  const ends = [run.startedAt, ...run.steps.map(({ endedAt }) => endedAt)];
  const at = run.steps.find((one) => one.stepId === run.pause?.stepId)?.endedAt;
  const last = Math.max(...ends.flatMap((end) => momentOf(end) ?? []));
  const from = momentOf(at) ?? (Number.isFinite(last) ? last : now);
  return {
    stepId: run.pause.stepId,
    name: "Paused",
    who: "You",
    agent: null,
    state: null,
    span: { from, to: Math.max(from, now) },
    waits: true,
    asks: null,
  };
}

// The length of some stretches together, counting what overlaps once.
function together(spans: readonly Span[]): number {
  let total = 0;
  let reached = 0;
  for (const { from, to } of spans.toSorted((left, right) => left.from - right.from)) {
    total += Math.max(0, to - Math.max(from, reached));
    reached = Math.max(reached, to);
  }
  return total;
}

/** The steps of a run in the order they started, the ones not started last. */
export function timelineOf(work: WorkView, run: RunView, now: number): Timeline {
  const steps = run.workflow.steps.map((step) => rowOf(work, run, step, now));
  const startOf = (row: TimeRow) => row.span?.from ?? Number.POSITIVE_INFINITY;
  const paused = pauseRow(run, now);
  const rows = steps.toSorted((left, right) => startOf(left) - startOf(right));
  if (paused) rows.splice(rows.findLastIndex((row) => row.span !== null) + 1, 0, paused);
  const spans = rows.flatMap(({ span }) => span ?? []);
  const from = momentOf(run.startedAt) ?? Math.min(now, ...spans.map((span) => span.from));
  const last = Math.max(from, ...(run.endedAt ? [] : [now]), ...spans.map((span) => span.to));
  const to = momentOf(run.endedAt) ?? last;
  const waited = together(rows.flatMap((row) => (row.waits && row.span ? [row.span] : [])));
  return { rows, whole: { from, to }, waited };
}
