import type { Receipt, RunView } from "@combraton/drawing/views";
import type { NumberedRunEvent } from "@combraton/runner";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { Live } from "./live.ts";
import { type Look, lookAt } from "./look.ts";
import { mergeRisksOf } from "./merge-risks.ts";
import { notProved, type Past } from "./not-proved.ts";
import { planLines } from "./plan-changes.ts";
import { proofOf } from "./proof.ts";
import type { RunRecord } from "./records.ts";
import {
  agentOf,
  changedBy,
  type EndedRound,
  endedRounds,
  eventsOf,
  withTaken,
} from "./run-past.ts";
import { keepNotes, notesNow, notesOf } from "./step-notes.ts";
import { Store } from "./store.ts";
import { whereTaken } from "./taken-over.ts";
import { runView } from "./view.ts";
import { nobodyKnows } from "./words.ts";

const costOf = (rounds: readonly EndedRound[]) => {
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

const allowedIn = ({ workflow, allowedByItself = [] }: RunView): Partial<Receipt> => {
  const allowed = allowedByItself.flatMap(({ stepId, command, folder, at }) => {
    const step = workflow.steps.find(({ id }) => id === stepId);
    return step ? [{ stepId, name: step.name, command, folder, times: at.length }] : [];
  });
  return allowed.length === 0 ? {} : { allowedByItself: allowed };
};

const provedIn = (steps: Past["steps"]): Receipt["proved"] =>
  steps.flatMap(({ step, view: { proved, line, warning } }) => {
    if (step.kind !== "check" || !proved) return [];
    const { name, command } = step;
    return [{ name, command, line: [line, warning].filter(Boolean).join(" ") }];
  });

/** The account of a run, made only from its drawing, what happened and the files that differ. */
export function receiptOf(
  run: RunRecord,
  events: readonly NumberedRunEvent[],
  files: readonly string[],
  /** Those of them that were there before. Empty when only the names are known. */
  older: readonly string[] = [],
): Receipt {
  const view = runView(run, events);
  const steps = view.steps.flatMap((one) => {
    const step = run.plan.workflow.steps.find(({ id }) => id === one.stepId);
    return step ? [{ step, view: one }] : [];
  });
  // What a run took over cost nothing here, and its notes are on the receipt of the other one.
  const rounds = endedRounds(run, events);
  const past: Past = {
    isOver: view.endedAt !== null,
    takenWhere: whereTaken(run.plan.begunFrom),
    steps,
    rounds: endedRounds(run, withTaken(run, events)),
    proof: proofOf(run, events, view.steps),
  };
  const until = view.endedAt ?? events.at(-1)?.at ?? run.startedAt;
  const millisecondsAt = (at: string) => DateTime.toEpochMillis(DateTime.makeUnsafe(at));
  return {
    runId: run.runId,
    asked: run.plan.goal,
    done: steps
      .filter(({ step, view: { state } }) => step.kind !== "check" && state === "done")
      .map(({ step, view: { line } }) => ({ name: step.name, line }))
      .concat(planLines(run, events)),
    proved: provedIn(steps),
    // Without its log, the steps say nothing true.
    notProved: run.seen.endedUnread ? [nobodyKnows] : notProved(past, older),
    ...allowedIn(view),
    decisions: rounds.flatMap(({ step, end }) => notesOf(run, step, end)),
    files,
    ...costOf(rounds),
    milliseconds: Math.max(0, millisecondsAt(until) - millisecondsAt(run.startedAt)),
    mergedAt: run.mergedAt,
  };
}

/** The names of the files that a run changed, for its receipt. */
export const namesIn = ({ changes }: Pick<Look, "changes">) =>
  changes.files.map(({ path }) => path);

// Whether git's patch of a file takes an old line away. The names of the files stand before "@@".
function losesALine(patch: string): boolean {
  const lines = patch.split("\n");
  const first = lines.findIndex((line) => line.startsWith("@@"));
  if (first === -1) return false;
  return lines.slice(first).some((line, at, body) => {
    if (!line.startsWith("-")) return false;
    // A last line that only got its line end is written as taken away and added again.
    const again = `+${line.slice(1)}`;
    return !(body[at + 1]?.startsWith("\\") && body.includes(again, at + 2));
  });
}

/**
 * Of the files that were there before a run, those it removed or took an old line out of. One that
 * only got new lines is left out. Without a patch nobody knows, so the file is among them.
 */
export const olderIn = ({ changes }: Pick<Look, "changes">) => {
  const files = changes.files.filter(
    ({ how, patch }) => how === "removed" || (how === "changed" && (!patch || losesALine(patch))),
  );
  return namesIn({ changes: { ...changes, files } });
};

/** The run as it is now. Without its folder, what the agents said they changed is the best there is. */
const makeReceipt = Effect.fnUntraced(function* (run: RunRecord) {
  const events = yield* eventsOf(run);
  const files = [...new Set(endedRounds(run, withTaken(run, events)).flatMap(changedBy))];
  const without = { run, events, receipt: receiptOf(run, events, files) };
  if (run.folder === null) return without;
  return yield* lookAt(run, run.folder).pipe(
    Effect.map((look) => ({
      ...look,
      receipt: receiptOf(look.run, look.events, namesIn(look), olderIn(look)),
    })),
    // The reason is in the log already.
    Effect.orElseSucceed(() => without),
  );
});

/**
 * Keeps what was found in the folder of a run that rests, so that its card, its receipt and the
 * comparison say the same. What a merge took stays as it was then. Only a run that is over has a
 * receipt to keep.
 */
const keep = Effect.fn("keep")(function* (
  found: Pick<Look, "run" | "events">,
  receipt: Receipt | null,
  isFirst = false,
) {
  const { runId, workId, seen } = found.run;
  yield* (yield* Store).changeRun(runId, (run) => {
    // It may have gone on since somebody looked.
    if (run.mergedAt !== null || run.eventsSeen !== found.run.eventsSeen) return run;
    // Whoever kept one meanwhile has looked later.
    if (isFirst && run.receipt !== null) return run;
    const changed = { ...run, receipt, seen: { ...run.seen, now: seen.now } };
    return { ...changed, view: runView(changed, found.events) };
  });
  yield* (yield* Live).refresh(workId);
});

/**
 * Makes the card of a run by the rules of this version, from the events that it was made from before.
 * A run without a kept receipt gets one by these rules, and both must say the same.
 */
export const remakeCard = Effect.fn("remakeCard")(function* (run: RunRecord) {
  const events = yield* eventsOf(run);
  yield* (yield* Store).changeRun(run.runId, (now) => {
    // What was kept meanwhile is newer.
    const isKept = now.mergedAt !== null || now.receipt !== null;
    if (isKept || now.eventsSeen !== run.eventsSeen) return now;
    return { ...now, view: runView(now, events) };
  });
  yield* (yield* Live).refresh(run.workId);
});

/** Looks at a run for the comparison or a merge, and keeps what is new when nothing works there. */
export const lookAndKeep = Effect.fn("lookAndKeep")(function* (run: RunRecord, folder: string) {
  const look = yield* lookAt(run, folder);
  const isOver = run.endedAt !== null;
  const rests = isOver || run.view?.state === "paused";
  if (rests && run.mergedAt === null && run.seen.now !== look.run.seen.now) {
    const receipt = isOver ? receiptOf(look.run, look.events, namesIn(look), olderIn(look)) : null;
    yield* Effect.uninterruptible(keep(look, receipt));
  }
  return look;
});

/** Makes the receipt of a run that has ended, and keeps it as it is from then on. */
export const keepReceipt = Effect.fn("keepReceipt")(function* (runId: string) {
  const { receipt: made, ...found } = yield* makeReceipt(yield* (yield* Store).run(runId));
  yield* keepNotes(runId, found.events);
  yield* keep(found, made, true);
  return made;
});

/** The receipt of a run, also in the middle of it, with what the person said about its notes since. */
export const receipt = Effect.fn("receipt")(function* ({ runId }: { readonly runId: string }) {
  const run = yield* (yield* Store).run(runId);
  const made =
    run.receipt ??
    (yield* run.endedAt === null
      ? Effect.map(makeReceipt(run), (now) => now.receipt)
      : Effect.uninterruptible(keepReceipt(runId)));
  const { notes: decisions, dropped } = yield* notesNow(run, made.decisions);
  const notesDropped = dropped === 0 ? {} : { notesDropped: dropped };
  // A merged run has them in the receipt that was kept then.
  const notProved = [...made.notProved, ...(yield* mergeRisksOf(run))];
  return { ...made, notProved, decisions, ...notesDropped, mergedAt: run.mergedAt };
});
