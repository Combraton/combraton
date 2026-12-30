// What came out of a run, for its page alone: the last answer, the files outside and what is open.
import { keysHidden } from "@combraton/drawing";
import type { RunAnswer, RunResult, StepView } from "@combraton/drawing/views";
import { besideResult, type NumberedRunEvent } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { rootOf } from "./family.ts";
import { resultOf } from "./project-work.ts";
import { receipt } from "./receipt.ts";
import type { RunRecord } from "./records.ts";
import { agentOf, eventsOf, toldIn, withTaken } from "./run-past.ts";
import { Store } from "./store.ts";
import { lookAtTold } from "./told-files.ts";
import { runView } from "./view.ts";

const lastEnd = (events: readonly NumberedRunEvent[], stepId: string) =>
  events
    .flatMap(({ event }) =>
      event.type === "stepEnded" && event.stepId === stepId ? [event.end] : [],
    )
    .at(-1);

/** The whole last answer of a step, also of one that a second path took over. */
function saidBy(run: RunRecord, events: readonly NumberedRunEvent[], view: StepView): string {
  if (!view.reused) return lastEnd(events, view.stepId)?.said ?? "";
  const said = run.plan.reused.find(({ stepId }) => stepId === view.stepId)?.said ?? "";
  // The app put lines of its own before these words, for the agents after it.
  const end = lastEnd(run.plan.taken?.events ?? [], view.stepId);
  const beside = end ? besideResult(end) : "";
  return said.startsWith(beside) ? said.slice(beside.length) : said;
}

function answerOf(run: RunRecord, events: readonly NumberedRunEvent[]): RunAnswer | null {
  const view = runView(run, events);
  const found = resultOf(view);
  const step = view.workflow.steps.find(({ id }) => id === found?.stepId);
  const agent = step ? agentOf(step) : null;
  if (!found || !step || agent === null) return null;
  const { stepId, line, reused } = found;
  // The line comes without keys, so the words beside it have to be without them too.
  const said = keysHidden(saidBy(run, events, found).trim());
  return { stepId, name: step.name, agent, line, said: line.includes(said) ? null : said, reused };
}

// What a run took over is as old as the run that all of it goes back to.
const beganOf = Effect.fnUntraced(function* (run: RunRecord) {
  const runs = yield* (yield* Store).runsOf(run.workId);
  return { own: run.startedAt, taken: rootOf(run, runs).startedAt };
});

/** What came out of a run, worked out from what is saved of it and from the disk as it is now. */
export const runResult = Effect.fn("runResult")(function* ({ runId }: { readonly runId: string }) {
  const run = yield* (yield* Store).run(runId);
  const events = yield* eventsOf(run);
  const began = yield* beganOf(run);
  const told = toldIn(withTaken(run, events)).flatMap((one) => {
    const step = run.plan.workflow.steps.find(({ id }) => id === one.stepId);
    const runBegan = one.number < 1 ? began.taken : began.own;
    return step ? [{ ...one, name: step.name, runBegan }] : [];
  });
  const result: RunResult = {
    runId,
    answer: answerOf(run, events),
    files: yield* lookAtTold(told, run.folder),
    open: (yield* receipt({ runId })).notProved,
  };
  return result;
});
