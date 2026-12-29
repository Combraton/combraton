// How the server answers about all runs of a piece of work. No screen asks for these yet.
import { type Answers, fails } from "./lane.ts";

const notHere = fails("No example has older runs yet.", "Look at another one.", "notNow");

/** The calls about older runs, one more run and a copy. */
export const moreRunsAnswers = {
  listRuns: () => Promise.resolve({ runs: [] }),
  showRun: () => Promise.resolve({ runs: [] }),
  toRunAgain: notHere,
  runAgain: notHere,
  startPlaces: notHere,
  startFromStep: notHere,
  copyWork: notHere,
} satisfies Answers;
