// What a receipt says beyond its own fields: what the run's steps add to it, and its plain text.
import { oneLine, receiptText } from "@combraton/drawing";
import type { NoteView, Receipt, RunView } from "@combraton/drawing/views";

import { doneBy } from "./done-by.ts";
import { branchWords, isOver, pathNames } from "./words.ts";

/** A line of what was done, with where its result came from when it did not run here. */
export interface DoneLine {
  readonly name: string;
  readonly line: string;
  /** The agent, with the model and the effort that the drawing names. `null` when it is not sure. */
  readonly by: string | null;
  readonly takenFrom: "your chat" | "the first path" | null;
}

const isQuestion = (run: RunView, name: string) =>
  run.workflow.steps.some((step) => step.kind === "question" && step.name === name);

// The names of the steps whose result was not made in this run.
const reusedNames = (run: RunView): ReadonlySet<string> => {
  const reused = new Set(run.steps.flatMap((view) => (view.reused ? [view.stepId] : [])));
  return new Set(run.workflow.steps.flatMap(({ id, name }) => (reused.has(id) ? [name] : [])));
};

/** What the agents did. The person's own answers stand under the decisions. */
export function doneLines(receipt: Receipt, run: RunView): readonly DoneLine[] {
  const reused = reusedNames(run);
  // A first path takes nothing over but the chat that the work started in.
  const from = run.path === "first" ? "your chat" : "the first path";
  return receipt.done
    .filter(({ name }) => !isQuestion(run, name))
    .map(({ name, line }) => ({
      name,
      line,
      by: doneBy(run, name),
      takenFrom: reused.has(name) ? from : null,
    }));
}

/** What the person's note for the second path is called, among their answers. */
export const noteName = "Your note for the new path";

/**
 * What the person answered when the drawing asked, with the note of the new path behind the
 * answers of the first one, because it came after them and may say otherwise.
 */
export function answersGiven(receipt: Receipt, run: RunView) {
  const answers = receipt.done.filter(({ name }) => isQuestion(run, name));
  const note = run.branchedFrom?.note.trim() ?? "";
  if (note === "") return answers;
  const reused = reusedNames(run);
  const noted = { name: noteName, line: `“${note}”` };
  const before = answers.filter(({ name }) => reused.has(name));
  return [...before, noted, ...answers.filter(({ name }) => !reused.has(name))];
}

/** What stands beside a line that was taken over, on the screen and in the copied text. */
export const takenWords = {
  "your chat": { shown: "From your chat.", copied: "from your chat" },
  "the first path": {
    shown: "Taken over from the first path.",
    copied: "taken over from the first path",
  },
} as const;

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
  const done = doneLines(receipt, run).map(({ name, line, by, takenFrom }) => {
    const more = [by, takenFrom && takenWords[takenFrom].copied].filter((word) => word !== null);
    return { name, line: more.length === 0 ? line : `${line} (${more.join(", ")})` };
  });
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
