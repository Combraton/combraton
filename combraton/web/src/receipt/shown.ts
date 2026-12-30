// Everything on the receipt and the comparison that an agent, a program or a file has worded.
// It goes through here before it is shown, so that no sign in it hides or turns letters, and no key
// is shown.
import { keysHidden, linesOf, showCommand, showSentence as plainly } from "@combraton/drawing";
import type { PathSummary, Receipt, RunView } from "@combraton/drawing/views";

const showSentence = (text: string) => plainly(keysHidden(text));

/**
 * A text of several lines as the screens show it. It keeps its lines. Keys are hidden first, in the
 * whole text: a line of a long key looks like nothing when it stands alone.
 */
export const shownLines = (text: string) => linesOf(keysHidden(text)).map(plainly).join("\n");

/** A line of what was done as the screens show it. */
export const shownLine = <Line extends { readonly name: string; readonly line: string }>(
  told: Line,
): Line => ({ ...told, name: showSentence(told.name), line: showSentence(told.line) });

/** A receipt as the screens show it. The text to copy is made from the receipt as it came. */
export const shownReceipt = (receipt: Receipt): Receipt => ({
  ...receipt,
  asked: shownLines(receipt.asked),
  done: receipt.done.map(shownLine),
  proved: receipt.proved.map(({ name, command, line }) => ({
    name: showSentence(name),
    command: showCommand(keysHidden(command)),
    line: showSentence(line),
  })),
  notProved: receipt.notProved.map(showSentence),
  ...(receipt.allowedByItself && {
    allowedByItself: receipt.allowedByItself.map((one) => ({
      ...one,
      name: showSentence(one.name),
      command: showCommand(keysHidden(one.command)),
    })),
  }),
  decisions: receipt.decisions.map((note) => ({ ...note, text: shownLines(note.text) })),
});

/** A run as the screens show it: its sentence, the names and lines of its steps, and the note. */
export const shownRun = (run: RunView): RunView => ({
  ...run,
  now: showSentence(run.now),
  workflow: {
    ...run.workflow,
    steps: run.workflow.steps.map((step) => ({ ...step, name: showSentence(step.name) })),
  },
  steps: run.steps.map((step) => ({ ...step, line: showSentence(step.line) })),
  branchedFrom: run.branchedFrom && {
    ...run.branchedFrom,
    note: shownLines(run.branchedFrom.note),
  },
});

/** A path in short, as the comparison shows it. */
export const shownSummary = (path: PathSummary): PathSummary => ({
  ...path,
  // A line for each agent that worked on the path.
  approach: shownLines(path.approach),
  wentWrong: path.wentWrong.map(showSentence),
});
