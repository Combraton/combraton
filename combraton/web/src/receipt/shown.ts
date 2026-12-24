// Everything on the receipt and the comparison that an agent, a program or a file has worded.
// It goes through here before it is shown, so that no sign in it hides or turns letters.
import { showSigns } from "@combraton/drawing";
import type { PathSummary, Receipt, RunView } from "@combraton/drawing/views";

// Text of several lines keeps them. Everything else that hides is written out.
const lines = (text: string) =>
  text.replaceAll("\r\n", "\n").replace(/[^\n\t]+/g, (part) => showSigns(part));

/** A receipt as the screens show it. The text to copy is made from the receipt as it came. */
export const shownReceipt = (receipt: Receipt): Receipt => ({
  ...receipt,
  asked: lines(receipt.asked),
  done: receipt.done.map(({ name, line }) => ({ name: showSigns(name), line: showSigns(line) })),
  proved: receipt.proved.map(({ name, command, line }) => ({
    name: showSigns(name),
    command: showSigns(command),
    line: showSigns(line),
  })),
  notProved: receipt.notProved.map(showSigns),
  decisions: receipt.decisions.map((note) => ({ ...note, text: lines(note.text) })),
});

/** A run as the screens show it: its sentence, the names and lines of its steps, and the note. */
export const shownRun = (run: RunView): RunView => ({
  ...run,
  now: showSigns(run.now),
  workflow: {
    ...run.workflow,
    steps: run.workflow.steps.map((step) => ({ ...step, name: showSigns(step.name) })),
  },
  steps: run.steps.map((step) => ({ ...step, line: showSigns(step.line) })),
  branchedFrom: run.branchedFrom && {
    ...run.branchedFrom,
    note: lines(run.branchedFrom.note),
  },
});

/** A path in short, as the comparison shows it. */
export const shownSummary = (path: PathSummary): PathSummary => ({
  ...path,
  approach: showSigns(path.approach),
  wentWrong: path.wentWrong.map(showSigns),
});
