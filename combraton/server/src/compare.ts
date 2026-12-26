// Both paths of a piece of work beside each other: only facts, and never which one is better.
import { agentNames, capital, oneLine, stepsAfter, thePath } from "@combraton/drawing";
import type { Comparison, FileChange, PathSummary } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";

import { notNow } from "./errors.ts";
import type { Look } from "./look.ts";
import { mergeRisksOf } from "./merge-risks.ts";
import { lookAndKeep, namesIn, olderIn, receiptOf } from "./receipt.ts";
import type { RunRecord } from "./records.ts";
import { endedRounds } from "./run-past.ts";
import { Store } from "./store.ts";
import { runView } from "./view.ts";
import { wentWrong } from "./went-wrong.ts";
import { shownRuns } from "./work-view.ts";

/** What the agents of a path say they did, without the steps that both paths share. */
const approachOf = ({ run, events }: Look, shared: ReadonlySet<string>) => {
  const { workflow } = run.plan;
  const said = runView(run, events).steps.flatMap(({ stepId, state, line }) => {
    const step = workflow.steps.find(({ id }) => id === stepId);
    if (step?.kind !== "agent" || state !== "done" || shared.has(stepId)) return [];
    // One line for each agent, so that none can write one that reads as another agent's.
    return [`${agentNames[step.agent]}: ${oneLine(line)}`];
  });
  if (said.length > 0) return said.join("\n");
  return run.endedAt === null
    ? "No agent has finished a step of its own here yet."
    : "No agent finished a step of its own here.";
};

const summaryOf = (
  look: Look,
  risks: readonly string[],
  shared: ReadonlySet<string>,
): PathSummary => {
  const { run, events, changes } = look;
  const { notProved, proved, milliseconds, cost } = receiptOf(
    run,
    events,
    namesIn(look),
    olderIn(look),
  );
  const { steps } = runView(run, events);
  const isCheck = (stepId: string) =>
    run.plan.workflow.steps.some(({ id, kind }) => id === stepId && kind === "check");
  return {
    runId: run.runId,
    path: run.path,
    approach: approachOf(look, shared),
    checksPassed: proved.length,
    checksFailed: steps.filter(
      ({ stepId, state, reused }) => isCheck(stepId) && state === "failed" && !reused,
    ).length,
    reviewRounds: endedRounds(run, events).filter(
      ({ step, end }) => step.kind === "review" && end.verdict !== null,
    ).length,
    wentWrong: wentWrong(run, events),
    filesChanged: changes.files.length,
    milliseconds,
    cost,
    notProved: [...notProved, ...risks],
  };
};

const sideOf = (files: readonly FileChange[], path: string) => {
  const file = files.find((one) => one.path === path);
  return file ? { how: file.how, patch: file.patch } : null;
};

/** The last step that both paths share: the one of "Branch from here", or the one before a redo. */
const sameUntil = ({ branchedFrom: from, plan }: RunRecord) => {
  if (from === null || from.kind === "branch") return from?.stepId ?? null;
  const isBefore = (stepId: string) => stepsAfter(plan.workflow, stepId).has(from.stepId);
  return plan.reused.findLast(({ stepId }) => isBefore(stepId))?.stepId ?? null;
};

const lookAtPath = Effect.fnUntraced(function* (run: RunRecord) {
  if (run.folder !== null) return yield* lookAndKeep(run, run.folder);
  const message = `${capital(thePath[run.path])} has no folder, so there is nothing to compare yet.`;
  return yield* notNow(message, "Look at its drawing: it says what it waits for.");
});

/** Compares the two paths as they are now, also while one of them is still at work. */
export const compare = Effect.fn("compare")(function* ({ workId }: { readonly workId: string }) {
  const store = yield* Store;
  yield* store.work(workId);
  const [first, second] = shownRuns(yield* store.runsOf(workId));
  if (first === undefined || second === undefined) {
    return yield* notNow(
      "There is only one path, so there is nothing to compare.",
      "Open a finished step and choose “Branch from here” or “Redo this step”.",
    );
  }
  const looks = [lookAtPath(first), lookAtPath(second)] as const;
  const risks = [mergeRisksOf(first), mergeRisksOf(second)] as const;
  const [one, two, firstRisks, secondRisks] = yield* Effect.all([...looks, ...risks], {
    concurrency: 4,
  });
  const { reused } = second.plan;
  const shared = new Set(reused.map(({ stepId }) => stepId));
  const files = [...one.changes.files, ...two.changes.files];
  const paths = [...new Set(files.map(({ path }) => path))].toSorted();
  const comparison: Comparison = {
    sameUntil: sameUntil(second),
    paths: [summaryOf(one, firstRisks, shared), summaryOf(two, secondRisks, shared)],
    files: paths.map((path) => ({
      path,
      first: sideOf(one.changes.files, path),
      second: sideOf(two.changes.files, path),
    })),
  };
  return comparison;
});
