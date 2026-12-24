// What a receipt says beyond its own fields: what the run's steps add to it, and its plain text.
import { receiptText, type Step } from "@combraton/drawing";
import type { NoteView, Receipt, RunView } from "@combraton/drawing/views";

import { branchWords, isOver, pathNames } from "./words.ts";

/** A line of what was done. `takenOver` means that it ran on the first path and not here. */
export interface DoneLine {
  readonly name: string;
  readonly line: string;
  readonly takenOver: boolean;
}

const stepsWithViews = (run: RunView) =>
  run.workflow.steps.flatMap((step) => {
    const view = run.steps.find(({ stepId }) => stepId === step.id);
    return view ? [{ step, view }] : [];
  });

const isQuestion = (run: RunView, name: string) =>
  run.workflow.steps.some((step) => step.kind === "question" && step.name === name);

/** What the agents did. The person's own answers stand under the decisions. */
export function doneLines(receipt: Receipt, run: RunView): readonly DoneLine[] {
  const takenOver = new Set(
    stepsWithViews(run).flatMap(({ step, view }) => (view.reused ? [step.name] : [])),
  );
  return receipt.done
    .filter(({ name }) => !isQuestion(run, name))
    .map(({ name, line }) => ({ name, line, takenOver: takenOver.has(name) }));
}

/** What the person answered when the drawing asked. */
export const answersGiven = (receipt: Receipt, run: RunView) =>
  receipt.done.filter(({ name }) => isQuestion(run, name));

const leftWords: Readonly<Record<string, string>> = {
  waiting: "did not run",
  working: "was still at work",
  needsYou: "was waiting for you",
  failed: "failed",
  stopped: "was stopped",
};

const notFinished = ({ step, view }: { readonly step: Step; readonly view: { state: string } }) => {
  const left = leftWords[view.state];
  // A check that did not pass is listed under what is not proved.
  return step.kind === "check" || left === undefined ? [] : [`"${step.name}" ${left}.`];
};

/** The steps that a run which is over never finished, so that nobody takes it for a whole one. */
export const unfinished = (run: RunView): readonly string[] =>
  isOver(run) ? stepsWithViews(run).flatMap(notFinished) : [];

/** The first words of a receipt that is read somewhere else: which path, and how the run stands. */
export function headline(run: RunView, paths: number): string {
  const named = paths > 1 ? `${pathNames[run.path]}. ` : "";
  const open = isOver(run) ? "" : " This run is not over, so this may still change.";
  return `${named}${run.now}${open}`;
}

/** The notes as the person has left them on screen: kept is confirmed, dropped is gone. */
export function decidedNotes(
  notes: readonly NoteView[],
  decided: ReadonlyMap<string, boolean>,
): readonly NoteView[] {
  return notes.flatMap((note) => {
    const keep = decided.get(note.memoryId);
    if (keep === false) return [];
    return [keep === true ? { ...note, confirmed: true } : note];
  });
}

/** The whole receipt as text, for someone who was not there. */
export function textToCopy(
  receipt: Receipt,
  {
    run,
    paths,
    decided,
  }: {
    readonly run: RunView;
    readonly paths: number;
    readonly decided: ReadonlyMap<string, boolean>;
  },
): string {
  const branch = run.branchedFrom ? [branchWords(run.branchedFrom, run.workflow)] : [];
  const done = receipt.done.map((step) => {
    const taken = doneLines(receipt, run).some((one) => one.name === step.name && one.takenOver);
    return taken ? { ...step, line: `${step.line} (taken over from the first path)` } : step;
  });
  const notProved = [...receipt.notProved, ...unfinished(run)];
  const text = receiptText({
    ...receipt,
    done,
    notProved,
    decisions: [...decidedNotes(receipt.decisions, decided)],
  });
  const merged = receipt.mergedAt ? ["It was merged into the project folder, not committed."] : [];
  return [headline(run, paths), ...branch, ...merged, "", text].join("\n");
}
