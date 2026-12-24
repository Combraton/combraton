// What a receipt says beyond its own fields: what the run's steps add to it, and its plain text.
import { oneLine, receiptText } from "@combraton/drawing";
import type { NoteView, Receipt, RunView } from "@combraton/drawing/views";

import { branchWords, isOver, pathNames } from "./words.ts";

/** A line of what was done. `takenOver` means that it ran on the first path and not here. */
export interface DoneLine {
  readonly name: string;
  readonly line: string;
  readonly takenOver: boolean;
}

const isQuestion = (run: RunView, name: string) =>
  run.workflow.steps.some((step) => step.kind === "question" && step.name === name);

/** What the agents did. The person's own answers stand under the decisions. */
export function doneLines(receipt: Receipt, run: RunView): readonly DoneLine[] {
  const reused = new Set(run.steps.flatMap((view) => (view.reused ? [view.stepId] : [])));
  const takenOver = new Set(
    run.workflow.steps.flatMap(({ id, name }) => (reused.has(id) ? [name] : [])),
  );
  return receipt.done
    .filter(({ name }) => !isQuestion(run, name))
    .map(({ name, line }) => ({ name, line, takenOver: takenOver.has(name) }));
}

/** What the person answered when the drawing asked. */
export const answersGiven = (receipt: Receipt, run: RunView) =>
  receipt.done.filter(({ name }) => isQuestion(run, name));

/** The first words of a receipt that is read somewhere else: which path, and how the run stands. */
function headline(run: RunView, paths: number): string {
  const named = paths > 1 ? `${pathNames[run.path]}. ` : "";
  const open = isOver(run) ? "" : " This run is not over, so this may still change.";
  return `${named}${run.now}${open}`;
}

/** The notes as the person has left them on screen: kept is confirmed, dropped is gone. */
function decidedNotes(
  notes: readonly NoteView[],
  decided: ReadonlyMap<string, boolean>,
): readonly NoteView[] {
  return notes.flatMap((note) => {
    const keep = decided.get(note.memoryId);
    if (keep === false) return [];
    return [keep === true ? { ...note, confirmed: true } : note];
  });
}

// The person's answers are decisions, as on the screen, and not something an agent did.
const answerNotes = (receipt: Receipt, run: RunView): readonly NoteView[] =>
  answersGiven(receipt, run).map(({ name, line }) => ({
    memoryId: `answer ${name}`,
    kind: "decision",
    text: `${name}: ${line}`,
    by: "person",
    confirmed: true,
    files: [],
  }));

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
  // How the run stands and how the path started hold names, answers, notes and errors from outside.
  const top = oneLine(headline(run, paths));
  const branch = run.branchedFrom ? [oneLine(branchWords(run.branchedFrom, run.workflow))] : [];
  const done = doneLines(receipt, run).map(({ name, line, takenOver }) => ({
    name,
    line: takenOver ? `${line} (taken over from the first path)` : line,
  }));
  const decisions = [...answerNotes(receipt, run), ...decidedNotes(receipt.decisions, decided)];
  const droppedHere = receipt.decisions.filter(({ memoryId }) => decided.get(memoryId) === false);
  const notesDropped = (receipt.notesDropped ?? 0) + droppedHere.length;
  const text = receiptText(
    { ...receipt, done, decisions, notesDropped },
    { onlyOwnSteps: run.path === "second" },
  );
  const merged = receipt.mergedAt ? ["It was merged into the project folder, not committed."] : [];
  return [top, ...branch, ...merged, "", text].join("\n");
}
