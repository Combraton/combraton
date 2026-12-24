import type { Step } from "@combraton/drawing";
import type { Receipt, StepView } from "@combraton/drawing/views";
import { type NumberedRunEvent, RunFolders } from "@combraton/runner";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { type Proof, proofOf } from "./proof.ts";
import type { RunRecord } from "./records.ts";
import { agentOf, changedBy, type EndedRound, endedRounds, eventsOf } from "./run-past.ts";
import { keepNotes, notesNow, notesOf } from "./step-notes.ts";
import { Store } from "./store.ts";
import { runView } from "./view.ts";

interface Past {
  readonly steps: readonly { readonly step: Step; readonly view: StepView }[];
  readonly rounds: readonly EndedRound[];
  readonly proof: Proof;
}

const checkProblem = ({ step, view }: Past["steps"][number]) => {
  if (step.kind !== "check" || view.proved) return [];
  if (view.reused) return [`"${step.name}" ran only on the first path, not here.`];
  if (view.state === "stopped") return [`"${step.name}" was stopped before its end.`];
  return [`"${step.name}" ${view.state === "failed" ? "did not pass" : "did not run"}.`];
};

const changeProblem = (past: Past) => (one: Past["steps"][number]) => {
  const { step } = one;
  const last = past.rounds.findLast(
    (round) => round.step.id === step.id && changedBy(round).length > 0,
  );
  if (!last || last.number < past.proof.last) return [];
  const wasReviewed = past.rounds.some(
    ({ end, number }) => end.verdict === "approved" && number > last.number,
  );
  return [
    wasReviewed
      ? `An agent approved what "${step.name}" changed, but no command checked it.`
      : `Nothing checked what "${step.name}" changed.`,
  ];
};

const reviewProblem = ({ step, view }: Past["steps"][number], { rounds }: Past) => {
  const last = rounds.findLast((round) => round.step.id === step.id);
  if (step.kind !== "review" || view.state === "waiting") return [];
  return last?.end.verdict === "sendBack" ? [`"${step.name}" did not approve the work.`] : [];
};

/** What the person has to know before they trust the work. It is never empty without a proof. */
const notProved = (past: Past): readonly string[] => {
  const problems = past.steps.flatMap((one) => [
    ...checkProblem(one),
    ...changeProblem(past)(one),
    ...reviewProblem(one, past),
  ]);
  const isProved = past.steps.some(({ view }) => view.proved);
  return problems.length === 0 && !isProved ? ["No command checked this work."] : problems;
};

const costOf = ({ rounds }: Past) => {
  const known = rounds.flatMap(({ end }) => (end.cost === null ? [] : [end.cost]));
  const missing = rounds.flatMap(({ step, end }) => {
    const agent = agentOf(step);
    return agent === null || end.cost !== null ? [] : [agent];
  });
  return {
    cost: known.length === 0 ? null : known.reduce((sum, one) => sum + one, 0),
    costMissingFor: [...new Set(missing)],
  };
};

/** The account of a run, made only from its drawing, what happened and the files that differ. */
export function receiptOf(
  run: RunRecord,
  events: readonly NumberedRunEvent[],
  files: readonly string[],
): Receipt {
  const view = runView(run, events);
  const steps = view.steps.flatMap((one) => {
    const step = run.plan.workflow.steps.find(({ id }) => id === one.stepId);
    return step ? [{ step, view: one }] : [];
  });
  const proof = proofOf(run, events, view.steps);
  const past: Past = { steps, proof, rounds: endedRounds(run, events) };
  const until = view.endedAt ?? events.at(-1)?.at ?? run.startedAt;
  const millisecondsAt = (at: string) => DateTime.toEpochMillis(DateTime.makeUnsafe(at));
  return {
    runId: run.runId,
    asked: run.plan.goal,
    done: steps
      .filter(({ step, view: { state } }) => step.kind !== "check" && state === "done")
      .map(({ step, view: { line } }) => ({ name: step.name, line })),
    proved: steps.flatMap(({ step, view: { proved, line } }) =>
      step.kind === "check" && proved ? [{ name: step.name, command: step.command, line }] : [],
    ),
    notProved: notProved(past),
    decisions: past.rounds.flatMap(({ step, end }) => notesOf(run, step, end)),
    files,
    ...costOf(past),
    milliseconds: Math.max(0, millisecondsAt(until) - millisecondsAt(run.startedAt)),
    mergedAt: run.mergedAt,
  };
}

const makeReceipt = Effect.fnUntraced(function* (run: RunRecord) {
  const events = yield* eventsOf(run);
  const reported = [...new Set(endedRounds(run, events).flatMap(changedBy))];
  const { folder } = run;
  const files =
    folder === null
      ? reported
      : yield* (yield* RunFolders).changes(folder).pipe(
          Effect.map((changes) => changes.files.map(({ path }) => path)),
          // Without the folder, what the agents said they changed is the best there is.
          Effect.catch(({ message, cause }) =>
            Effect.logWarning("The files of a receipt cannot be read", { message, cause }).pipe(
              Effect.as(reported),
            ),
          ),
        );
  return receiptOf(run, events, files);
});

/** Makes the receipt of a run that has ended, and keeps it as it is from then on. */
export const keepReceipt = Effect.fn("keepReceipt")(function* (runId: string) {
  const store = yield* Store;
  const ended = yield* store.run(runId);
  yield* keepNotes(runId, yield* eventsOf(ended));
  const made = yield* makeReceipt(ended);
  yield* store.changeRun(runId, (run) => ({ ...run, receipt: run.receipt ?? made }));
  return made;
});

/** The receipt of a run, also in the middle of it, with what the person said about its notes since. */
export const receipt = Effect.fn("receipt")(function* ({ runId }: { readonly runId: string }) {
  const run = yield* (yield* Store).run(runId);
  const made = run.receipt ?? (yield* run.endedAt === null ? makeReceipt(run) : keepReceipt(runId));
  const { notes: decisions, dropped } = yield* notesNow(run, made.decisions);
  const notesDropped = dropped === 0 ? {} : { notesDropped: dropped };
  return { ...made, decisions, ...notesDropped, mergedAt: run.mergedAt };
});
