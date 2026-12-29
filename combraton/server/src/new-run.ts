import { doneFirst, type Workflow } from "@combraton/drawing";
import type { ReusedStep } from "@combraton/runner";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { nothingSeen, type RunPlan, type RunRecord } from "./records.ts";
import { runView } from "./view.ts";

/** A run in which nothing has happened yet, also as the page shows it. */
export const newRun = Effect.fnUntraced(function* (
  about: Pick<RunRecord, "workId" | "path" | "branchedFrom" | "plan">,
) {
  const run: RunRecord = {
    ...about,
    runId: about.plan.runId,
    folder: null,
    folderRemoved: null,
    trouble: null,
    startedAt: DateTime.formatIso(yield* DateTime.now),
    endedAt: null,
    mergedAt: null,
    view: null,
    eventsSeen: 0,
    receipt: null,
    seen: nothingSeen,
  };
  return { ...run, view: runView(run, []) };
});

/**
 * This drawing as a run of `plan` has it. The card of a chat stands in front there, with the agent of
 * the chat.
 */
export const asInRun = (
  plan: Pick<RunPlan, "workflow" | "reused" | "taken">,
  drawn: Workflow,
): Workflow => {
  // An older version did not say which one is the chat. There a run took over nothing else.
  const isChat = ({ inChat = plan.taken === undefined }: ReusedStep) => inChat;
  const chat = plan.reused.find(isChat);
  if (chat === undefined) return drawn;
  const { stepId } = chat;
  const card = plan.workflow.steps.find(({ id }) => id === stepId);
  const { steps, ...same } = doneFirst(drawn, stepId);
  return { ...same, steps: steps.map((step) => (step.id === stepId ? (card ?? step) : step)) };
};

/** The run whose results this one took over, or `null` when it began at the first step. */
export const sourceIdOf = ({
  branchedFrom,
  plan,
}: Pick<RunRecord, "branchedFrom" | "plan">): string | null =>
  branchedFrom?.runId ?? plan.begunFrom?.runId ?? null;

/** The runs of a work that are no second path, each with the number that the person knows it by. */
export const numberedRuns = (runs: readonly RunRecord[]) =>
  runs.filter(({ path }) => path === "first").map((run, place) => ({ run, number: place + 1 }));

/** The number that the next run of a work gets. `runs` are all of that work. */
export const nextNumber = (runs: readonly RunRecord[]) => numberedRuns(runs).length + 1;

/** Whether this is a path of the newest run of its work. `runs` are all of that work. */
export const isOfNewest = (run: RunRecord, runs: readonly RunRecord[]) =>
  runs.findLast(({ path }) => path === "first")?.runId === (run.branchedFrom?.runId ?? run.runId);

/** The other path of the same piece of work. One that was ended before it had a folder is none. */
export const otherPathOf = (run: RunRecord, runs: readonly RunRecord[]) =>
  runs.find(
    ({ runId, branchedFrom, folder, endedAt }) =>
      (branchedFrom?.runId === run.runId || run.branchedFrom?.runId === runId) &&
      (folder !== null || endedAt === null),
  );
